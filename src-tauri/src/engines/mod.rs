//! Starts the programs the app needs when it needs them, and stops them again:
//! the model server, ComfyUI, the voice server and speech recognition.
//!
//! They rarely fit on one graphics card together, and an idle one still keeps
//! its memory, which makes the others slow. So:
//!
//! - Whoever uses an engine holds a `Lease`. The first lease starts it.
//! - Without leases for a while, it is stopped.
//! - If the card is full, idle engines make room. Work the player waits for
//!   takes precedence over work in the background, but nothing is interrupted.
//! - An engine that was already running, started by the player, is used and
//!   never stopped.
//! - If the language model still doesn't fit, as many of its layers as fit go
//!   on the card and the rest on the processor (slower), or all of it on the
//!   processor if almost nothing fits. Its status says so (`placement`), and
//!   the app tells the player and offers a lighter model (src/lib/vram.ts).
//!   When the card has room again, it goes back on the card.

pub mod bundled;
pub mod child_env;
pub mod install;
pub mod repair;
pub mod specs;

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::File;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    Llm,
    Comfy,
    Voice,
    Hearing,
}

pub const ALL: [Engine; 4] = [Engine::Llm, Engine::Comfy, Engine::Voice, Engine::Hearing];

/// Whether the player is waiting for the result.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Urgency {
    Now,
    Background,
}

/// How to run an engine.
#[derive(Clone, Debug)]
pub struct Spec {
    pub program: PathBuf,
    pub args: Vec<String>,
    /// Added when the card is taken for hours by training. None: can't do without it.
    pub cpu_args: Option<Vec<String>>,
    pub dir: Option<PathBuf>,
    pub env: Vec<(String, String)>,
    /// A guess, until it has been measured.
    pub memory_mb: u64,
    pub log: PathBuf,
    /// The model's layers, if it can run split between the card and the
    /// processor (llama-server's `-ngl`); None for the others.
    pub layers: Option<u32>,
}

/// Where an engine runs.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Placement {
    /// All on the graphics card: as fast as it gets.
    Card,
    /// Split: some layers on the card, the rest on the processor. Slower.
    Partial,
    /// All on the processor. Much slower.
    Cpu,
}

#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Stopped,
    Starting,
    /// Started by the app.
    Running,
    /// Started by someone else.
    External,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub engine: Engine,
    pub state: State,
    pub busy: bool,
    /// Why it can't be started by the app, if so.
    pub problem: Option<String>,
    /// Where it runs now (Card while stopped).
    pub placement: Placement,
    /// Split: how many of its `layers` are on the card.
    pub gpu_layers: Option<u32>,
    pub layers: Option<u32>,
    /// About how much of the card it takes (measured, else guessed), MB.
    pub memory_mb: Option<u64>,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    /// Off: engines are only used if they are running.
    pub manage: bool,
    pub idle_minutes: HashMap<Engine, f64>,
    /// The model file each engine runs, as chosen in Settings.
    #[serde(default)]
    pub models: HashMap<Engine, PathBuf>,
    /// More folders to find models in.
    #[serde(default)]
    pub model_folders: Vec<PathBuf>,
    /// Tokens of conversation for the language model.
    #[serde(default)]
    pub context: Option<u32>,
    /// The player lets the app fix known problems by itself (setting autoFix):
    /// here, ComfyUI's missing Python packages (repair.rs).
    #[serde(default)]
    pub auto_fix: bool,
}

impl Default for Config {
    fn default() -> Self {
        // Nothing is started before the frontend has passed on the settings.
        Config { manage: false, idle_minutes: HashMap::new(), models: HashMap::new(), model_folders: vec![], context: None, auto_fix: false }
    }
}

struct Slot {
    child: Option<Child>,
    /// Started on the processor: while training had the card, or because it was full.
    on_cpu: bool,
    /// Started split: this many layers on the card, the rest on the processor.
    gpu_layers: Option<u32>,
    /// Its model's layers, from when it was started.
    layers: Option<u32>,
    /// Split: all of it fits once this much of the card is free while it runs.
    /// Measured, not guessed from its layers, which would restart it every message.
    whole_fits_at: Option<u64>,
    /// Its guess of memory, from when it was started.
    guessed_mb: Option<u64>,
    /// When it last failed to start on the card for lack of memory.
    card_full_at: Option<Instant>,
    state: State,
    leases: u32,
    last_used: Instant,
    measured_mb: Option<u64>,
}

struct Inner {
    slots: HashMap<Engine, Slot>,
    config: Config,
}

type SpecOf = dyn Fn(Engine) -> Result<Spec, String> + Send + Sync;
type HealthUrl = dyn Fn(Engine) -> String + Send + Sync;
type Memory = dyn Fn() -> Option<u64> + Send + Sync;

pub struct Manager {
    inner: Mutex<Inner>,
    /// Only one engine starts at a time, or two would count on the same memory.
    starting: tokio::sync::Mutex<()>,
    spec_of: Box<SpecOf>,
    /// Answers once the engine is ready. 503 means "still loading".
    health_url: Box<HealthUrl>,
    /// Free memory of the card in MB; None if it can't be told.
    free_memory: Box<Memory>,
    /// Whether something else needs the card for a long time.
    card_is_taken: Box<dyn Fn() -> bool + Send + Sync>,
    on_change: Box<dyn Fn(Vec<Status>) + Send + Sync>,
    http: reqwest::Client,
}

/// Keeps an engine running while it is held.
pub struct Lease {
    manager: Arc<Manager>,
    engine: Engine,
}

impl Drop for Lease {
    fn drop(&mut self) {
        let mut inner = self.manager.lock();
        let slot = inner.slots.get_mut(&self.engine).expect("every engine has a slot");
        slot.leases -= 1;
        slot.last_used = Instant::now();
        drop(inner);
        self.manager.report();
    }
}

const START_TIMEOUT: Duration = Duration::from_secs(180);
const POLL: Duration = Duration::from_millis(250);
/// How long background work leaves an engine alone after its last use, so that
/// a conversation isn't interrupted between two messages.
const CONVERSATION_PAUSE: Duration = Duration::from_secs(180);
/// After this, background work gives up for now.
const BACKGROUND_WAIT: Duration = Duration::from_secs(4 * 3600);
/// The longest render, and a bit.
const FOREGROUND_WAIT: Duration = Duration::from_secs(330);
/// After the card was too full for an engine, how long it stays on the processor before trying again.
const CARD_RETRY: Duration = Duration::from_secs(600);
/// How long an engine may be too busy to answer before it counts as stuck.
const PATIENCE: Duration = Duration::from_secs(60);
/// Left free on the card when a model is split: the driver and the screen need some.
const RESERVE_MB: u64 = 600;
/// Fewer layers than this on the card aren't worth it: the processor alone is about as fast.
const MIN_LAYERS_ON_CARD: u32 = 4;

/// When nothing more can be stopped and it still doesn't fit: as many of its
/// layers on the card as fit, or the processor. As before if it can't be
/// split or the free memory can't be told: it copes with less, only slower.
fn split(spec: &Spec, needed: u64, free: Option<u64>) -> Room {
    let (Some(free), Some(layers)) = (free, spec.layers) else { return Room::Card };
    if free >= needed {
        return Room::Card;
    }
    let on_card = (layers as u64 * free.saturating_sub(RESERVE_MB) / needed.max(1)) as u32;
    if on_card >= MIN_LAYERS_ON_CARD {
        Room::Partial(on_card.min(layers.saturating_sub(1)))
    } else if spec.cpu_args.is_some() {
        Room::CpuOnly
    } else {
        Room::Card
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Health {
    Ready,
    /// Something is there, but it is loading or too busy to answer.
    NotYet,
    Gone,
}

enum Room {
    Card,
    /// This many layers on the card, the rest on the processor.
    Partial(u32),
    CpuOnly,
    /// Something has to finish first.
    Wait,
}

impl Manager {
    pub fn new(
        spec_of: impl Fn(Engine) -> Result<Spec, String> + Send + Sync + 'static,
        health_url: impl Fn(Engine) -> String + Send + Sync + 'static,
        free_memory: impl Fn() -> Option<u64> + Send + Sync + 'static,
        card_is_taken: impl Fn() -> bool + Send + Sync + 'static,
        on_change: impl Fn(Vec<Status>) + Send + Sync + 'static,
    ) -> Arc<Self> {
        let slot = || Slot { child: None, on_cpu: false, gpu_layers: None, layers: None, whole_fits_at: None, guessed_mb: None, card_full_at: None, state: State::Stopped, leases: 0, last_used: Instant::now(), measured_mb: None };
        Arc::new(Manager {
            inner: Mutex::new(Inner { slots: ALL.into_iter().map(|e| (e, slot())).collect(), config: Config::default() }),
            starting: tokio::sync::Mutex::new(()),
            spec_of: Box::new(spec_of),
            health_url: Box::new(health_url),
            free_memory: Box::new(free_memory),
            card_is_taken: Box::new(card_is_taken),
            on_change: Box::new(on_change),
            http: reqwest::Client::builder().no_proxy().timeout(Duration::from_secs(2)).build().unwrap_or_default(),
        })
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn configure(&self, config: Config) {
        specs::choose(&config);
        self.lock().config = config;
        self.report();
    }

    pub fn status(&self) -> Vec<Status> {
        let inner = self.lock();
        ALL.into_iter()
            .map(|engine| {
                let slot = &inner.slots[&engine];
                let placement = match (slot.child.is_some(), slot.on_cpu, slot.gpu_layers) {
                    (true, true, _) => Placement::Cpu,
                    (true, false, Some(_)) => Placement::Partial,
                    _ => Placement::Card,
                };
                Status {
                    engine,
                    state: slot.state,
                    busy: slot.leases > 0,
                    problem: (self.spec_of)(engine).err(),
                    placement,
                    gpu_layers: slot.gpu_layers.filter(|_| placement == Placement::Partial),
                    layers: slot.layers,
                    memory_mb: slot.measured_mb.or(slot.guessed_mb),
                }
            })
            .collect()
    }

    fn report(&self) {
        (self.on_change)(self.status());
    }

    fn set_state(&self, engine: Engine, state: State) {
        let slot_changed = {
            let mut inner = self.lock();
            let slot = inner.slots.get_mut(&engine).expect("every engine has a slot");
            std::mem::replace(&mut slot.state, state) != state
        };
        if slot_changed {
            self.report();
        }
    }

    async fn health(&self, engine: Engine) -> Health {
        match self.http.get((self.health_url)(engine)).send().await {
            Ok(response) if response.status() != reqwest::StatusCode::SERVICE_UNAVAILABLE => Health::Ready,
            Ok(_) => Health::NotYet,
            Err(e) if e.is_timeout() && !e.is_connect() => Health::NotYet,
            Err(_) => Health::Gone,
        }
    }

    /// Looks for engines that came or went without the app's doing.
    pub async fn refresh(&self) {
        for engine in ALL {
            let not_ours = || self.lock().slots[&engine].child.is_none();
            if not_ours() {
                let state = if self.health(engine).await == Health::Gone { State::Stopped } else { State::External };
                // Unless it was started while asking.
                if not_ours() {
                    self.set_state(engine, state);
                }
            }
        }
    }

    /// Makes sure the engine runs, and keeps it running while the lease is
    /// held. If the app can't start it, the lease is given anyway: the request
    /// then fails with the error for an engine that can't be reached.
    pub async fn acquire(self: &Arc<Self>, engine: Engine, urgency: Urgency) -> Result<Lease, String> {
        {
            let mut inner = self.lock();
            let slot = inner.slots.get_mut(&engine).expect("every engine has a slot");
            slot.leases += 1;
        }
        // From here on, so that an early return gives it back.
        let lease = Lease { manager: self.clone(), engine };
        self.report();

        let Ok(spec) = (self.spec_of)(engine) else {
            let state = if self.health(engine).await == Health::Gone { State::Stopped } else { State::External };
            self.set_state(engine, state);
            return Ok(lease);
        };
        let limit = Instant::now() + if urgency == Urgency::Now { FOREGROUND_WAIT } else { BACKGROUND_WAIT };
        let mut silent_since: Option<Instant> = None;
        // ComfyUI's packages, repaired once, outside the lock: it takes a while.
        let (mut repair_now, mut repaired) = (false, false);
        loop {
            {
                // Released between attempts: who waits for room must not keep others from starting.
                let _starting = self.starting.lock().await;
                let health = self.health(engine).await;
                // Split, and alone: has as much been freed since it started as was missing then?
                let split_now = {
                    let inner = self.lock();
                    let slot = &inner.slots[&engine];
                    slot.whole_fits_at.filter(|_| slot.child.is_some() && slot.leases == 1)
                };
                let fits_now = match split_now {
                    Some(wanted) => self.memory_now().await.is_some_and(|free| free >= wanted),
                    None => false,
                };
                let (ours, alone, slow_for_no_reason) = {
                    let inner = self.lock();
                    let slot = &inner.slots[&engine];
                    let card_was_full = slot.card_full_at.is_some_and(|at| at.elapsed() < CARD_RETRY);
                    (
                        slot.child.is_some(),
                        slot.leases == 1,
                        !(self.card_is_taken)() && ((slot.on_cpu && slot.leases == 1 && !card_was_full) || fits_now),
                    )
                };
                silent_since = (health == Health::NotYet).then(|| silent_since.unwrap_or_else(Instant::now));
                let stuck = silent_since.is_some_and(|since| since.elapsed() > PATIENCE);
                match health {
                    Health::Ready if !slow_for_no_reason => {
                        self.set_state(engine, if ours { State::Running } else { State::External });
                        return Ok(lease);
                    }
                    // Someone else's, or at work for someone else: the request has to wait for it.
                    Health::NotYet if stuck && !(ours && alone) => return Ok(lease),
                    Health::NotYet if !stuck => {}
                    _ if !self.lock().config.manage => {
                        self.set_state(engine, if ours { State::Running } else { State::Stopped });
                        return Ok(lease);
                    }
                    _ => {
                        self.stop(engine).await;
                        match self.make_room(engine, &spec, urgency).await {
                            Room::Wait => {}
                            room => match self.start_where_it_fits(engine, &spec, room).await {
                                Err(error) if engine == Engine::Comfy && !repaired => {
                                    let auto_fix = self.lock().config.auto_fix;
                                    match comfyui_problem(&spec).map(|d| d.next_step(auto_fix)) {
                                        Some(repair::Step::Repair) => repair_now = true,
                                        _ => return Err(error),
                                    }
                                }
                                started => {
                                    started?;
                                    return Ok(lease);
                                }
                            },
                        }
                    }
                }
            }
            if std::mem::take(&mut repair_now) {
                repaired = true;
                self.set_state(engine, State::Starting);
                let done = tokio::task::spawn_blocking({
                    let spec = spec.clone();
                    move || repair_comfyui(&spec)
                })
                .await;
                self.set_state(engine, State::Stopped);
                // What the nodes still lack doesn't keep ComfyUI from starting: ComfyUI says which failed to load.
                done.map_err(|e| e.to_string())?.map_err(|e| format!("Couldn't start ComfyUI: its Python packages are out of date, and installing them failed: {e}"))?;
                continue;
            }
            if Instant::now() > limit {
                return Err("The graphics card is busy with other work. Try again when it is done.".to_string());
            }
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
    }

    /// Stops idle engines until the next one fits.
    async fn make_room(&self, engine: Engine, spec: &Spec, urgency: Urgency) -> Room {
        if (self.card_is_taken)() {
            return if spec.cpu_args.is_some() { Room::CpuOnly } else { Room::Wait };
        }
        let needed = {
            let mut inner = self.lock();
            let slot = inner.slots.get_mut(&engine).expect("every engine has a slot");
            // Another model than the one measured: that says nothing about this one.
            if slot.guessed_mb.is_some_and(|guess| guess != spec.memory_mb) {
                slot.measured_mb = None;
            }
            slot.measured_mb.unwrap_or(spec.memory_mb)
        };
        loop {
            let free = self.memory_now().await;
            if free.is_some_and(|free| free >= needed) {
                return Room::Card;
            }
            let (next, others_are_busy) = {
                let inner = self.lock();
                let running = inner.slots.iter().filter(|(other, slot)| {
                    // Without a way to ask for the free memory: only ComfyUI is known to need the card for itself.
                    let in_the_way = free.is_some() || engine == Engine::Comfy || **other == Engine::Comfy;
                    **other != engine && slot.child.is_some() && !slot.on_cpu && in_the_way
                });
                let (idle, busy): (Vec<_>, Vec<_>) = running.partition(|(_, slot)| {
                    slot.leases == 0 && (urgency == Urgency::Now || slot.last_used.elapsed() >= CONVERSATION_PAUSE)
                });
                // ComfyUI first: it takes the most, and is missed the least.
                let next = idle.iter().max_by_key(|(other, _)| **other == Engine::Comfy).map(|(other, _)| **other);
                (next, !busy.is_empty())
            };
            match next {
                Some(idle) => self.stop(idle).await,
                None if others_are_busy => return Room::Wait,
                // Nothing of ours is in the way, and it still doesn't fit: split it, if it can be.
                None => return split(spec, needed, free),
            }
        }
    }

    /// Starts it as `room` says; if the card turns out too full after all (something
    /// that isn't ours), split it, then on the processor.
    async fn start_where_it_fits(&self, engine: Engine, spec: &Spec, room: Room) -> Result<(), String> {
        let mut room = room;
        // On the processor for lack of room (not for training): try the card again only after a while.
        if matches!(room, Room::CpuOnly) && !(self.card_is_taken)() {
            self.lock().slots.get_mut(&engine).expect("every engine has a slot").card_full_at = Some(Instant::now());
        }
        loop {
            let (cpu_only, gpu_layers) = match room {
                Room::CpuOnly => (true, None),
                Room::Partial(layers) => (false, Some(layers)),
                _ => (false, None),
            };
            match self.start(engine, spec, cpu_only, gpu_layers).await {
                Err(_) if !cpu_only && spec.cpu_args.is_some() && ran_out_of_memory(&spec.log) => {
                    self.lock().slots.get_mut(&engine).expect("every engine has a slot").card_full_at = Some(Instant::now());
                    let needed = spec.memory_mb;
                    room = match (room, split(spec, needed, self.memory_now().await)) {
                        // Split already, or it can't be: the processor.
                        (Room::Partial(_), _) | (_, Room::Card) => Room::CpuOnly,
                        (_, next) => next,
                    };
                }
                started => return started,
            }
        }
    }

    async fn memory_now(&self) -> Option<u64> {
        tokio::task::block_in_place(|| (self.free_memory)())
    }

    async fn start(&self, engine: Engine, spec: &Spec, cpu_only: bool, gpu_layers: Option<u32>) -> Result<(), String> {
        let before = self.memory_now().await;
        self.set_state(engine, State::Starting);
        let mut command = Command::new(&spec.program);
        child_env::clean(&mut command);
        command.args(&spec.args).envs(spec.env.iter().cloned()).stdin(Stdio::null());
        if cpu_only {
            command.args(spec.cpu_args.iter().flatten());
        } else if let Some(layers) = gpu_layers {
            command.args(["-ngl".to_string(), layers.to_string()]);
        }
        if let Some(dir) = &spec.dir {
            command.current_dir(dir);
        }
        let started = open_log(&spec.log).and_then(|(out, err)| {
            command.stdout(out).stderr(err);
            spawn(command).map_err(|e| format!("Couldn't start {}: {e}", spec.program.display()))
        });
        match started {
            Ok(child) => {
                let mut inner = self.lock();
                let slot = inner.slots.get_mut(&engine).expect("every engine has a slot");
                slot.child = Some(child);
                slot.on_cpu = cpu_only;
                slot.gpu_layers = gpu_layers.filter(|_| !cpu_only);
                slot.whole_fits_at = None;
                slot.layers = spec.layers;
                slot.guessed_mb = Some(spec.memory_mb);
            }
            Err(e) => {
                self.set_state(engine, State::Stopped);
                return Err(e);
            }
        }

        let limit = Instant::now() + START_TIMEOUT;
        while self.health(engine).await != Health::Ready {
            let exited = {
                let mut inner = self.lock();
                let child = inner.slots.get_mut(&engine).and_then(|slot| slot.child.as_mut());
                // None: stopped in the meantime.
                child.is_none_or(|child| !matches!(child.try_wait(), Ok(None)))
            };
            if exited || Instant::now() > limit {
                self.stop(engine).await;
                let why = if exited { "stopped while starting" } else { "didn't get ready" };
                let known = (engine == Engine::Comfy && exited).then(|| comfyui_problem(spec).map(|d| d.explain())).flatten();
                let advice = known.or_else(|| advice(&spec.program, &spec.log)).map(|a| format!("{a} ")).unwrap_or_default();
                return Err(format!("Couldn't start {}: it {why}. {advice}{}", spec.program.display(), log_tail(&spec.log)));
            }
            tokio::time::sleep(POLL).await;
        }
        let after = self.memory_now().await;
        if let (false, Some(_), Some(before), Some(after)) = (cpu_only, gpu_layers, before, after) {
            let mut inner = self.lock();
            let slot = inner.slots.get_mut(&engine).expect("every engine has a slot");
            let missing = slot.measured_mb.unwrap_or(spec.memory_mb).saturating_sub(before).max(RESERVE_MB);
            slot.whole_fits_at = Some(after + missing);
        }
        // Only all on the card says what it needs; split, it takes what was left.
        if let (false, None, Some(before), Some(after)) = (cpu_only, gpu_layers, before, after) {
            // ComfyUI loads its models later, so never less than the guess for it.
            let used = before.saturating_sub(after) + 300;
            let measured = if engine == Engine::Comfy { used.max(spec.memory_mb) } else { used };
            self.lock().slots.get_mut(&engine).expect("every engine has a slot").measured_mb = Some(measured);
        }
        self.set_state(engine, State::Running);
        Ok(())
    }

    /// Stops an engine the app started. Others are left alone.
    pub async fn stop(&self, engine: Engine) {
        let child = self.lock().slots.get_mut(&engine).and_then(|slot| slot.child.take());
        if let Some(child) = child {
            let _ = tokio::task::spawn_blocking(move || end(child)).await;
            // The driver needs a moment to give the memory back.
            tokio::time::sleep(Duration::from_millis(500)).await;
        }
        self.set_state(engine, State::Stopped);
    }

    /// Stops what hasn't been used for its time. Call every few seconds.
    pub async fn stop_idle(&self) {
        self.notice_crashes();
        let idle: Vec<Engine> = {
            let inner = self.lock();
            let time_is_up = |engine: &Engine, slot: &Slot| {
                let minutes = inner.config.idle_minutes.get(engine).copied().unwrap_or(10.0);
                slot.child.is_some() && slot.leases == 0 && slot.last_used.elapsed().as_secs_f64() > minutes * 60.0
            };
            inner.slots.iter().filter(|(engine, slot)| time_is_up(engine, slot)).map(|(engine, _)| *engine).collect()
        };
        for engine in idle {
            // Not while someone is just about to use it.
            let _starting = self.starting.lock().await;
            if self.lock().slots[&engine].leases == 0 {
                self.stop(engine).await;
            }
        }
    }

    fn notice_crashes(&self) {
        let mut crashed = false;
        for slot in self.lock().slots.values_mut().filter(|slot| slot.state == State::Running) {
            if slot.child.as_mut().is_some_and(|child| !matches!(child.try_wait(), Ok(None))) {
                slot.child = None;
                slot.state = State::Stopped;
                crashed = true;
            }
        }
        if crashed {
            self.report();
        }
    }

    /// Before training, which takes the card for hours.
    pub async fn make_room_for_training(&self) {
        let idle: Vec<Engine> = {
            let inner = self.lock();
            let idle = |slot: &Slot| slot.child.is_some() && slot.leases == 0 && slot.last_used.elapsed() >= CONVERSATION_PAUSE;
            inner.slots.iter().filter(|(_, slot)| idle(slot)).map(|(engine, _)| *engine).collect()
        };
        for engine in idle {
            self.stop(engine).await;
        }
    }

    /// When the app closes.
    pub fn stop_all(&self) {
        let children: Vec<Child> = self.lock().slots.values_mut().filter_map(|slot| slot.child.take()).collect();
        let threads: Vec<_> = children.into_iter().map(|child| std::thread::spawn(move || end(child))).collect();
        for thread in threads {
            let _ = thread.join();
        }
    }
}

fn open_log(path: &PathBuf) -> Result<(File, File), String> {
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let failed = |e: std::io::Error| format!("Couldn't write {}: {e}", path.display());
    let out = File::create(path).map_err(failed)?;
    let err = out.try_clone().map_err(failed)?;
    Ok((out, err))
}

/// Whether the engine's log says the graphics card had no room for it.
fn ran_out_of_memory(log: &PathBuf) -> bool {
    let text = String::from_utf8_lossy(&std::fs::read(log).unwrap_or_default()).to_lowercase();
    ["out_of_memory", "out of memory", "outofdevicememory", "failed to allocate"].iter().any(|sign| text.contains(sign))
}

/// ComfyUI stopped for a missing module: its venv lacks packages its code needs.
fn comfyui_problem(spec: &Spec) -> Option<repair::Diagnosis> {
    repair::diagnose(&spec.program, spec.dir.as_deref()?, &spec.log)
}

/// Installs the Python packages ComfyUI (as `spec` starts it) lacks into its venv
/// (repair.rs), with the tested versions; its output goes to comfyui-repair.log
/// beside ComfyUI's. Blocking. Returns what couldn't be installed for the custom nodes.
pub fn repair_comfyui(spec: &Spec) -> Result<Option<String>, String> {
    let root = spec.dir.as_deref().ok_or("ComfyUI's folder isn't known.")?;
    let tested = crate::ai::comfyui::comfyui_base_dir().join("tested-versions.json");
    repair::repair(&spec.program, root, Some(&tested), &spec.log.with_file_name("comfyui-repair.log"))
}

/// What to do, for a failure the log alone doesn't explain.
fn advice(program: &Path, log: &PathBuf) -> Option<String> {
    let text = String::from_utf8_lossy(&std::fs::read(log).unwrap_or_default()).into_owned();
    // A Python that can't find its own files. Not the app's doing any more (child_env), so the venv's.
    let lost = ["No module named 'encodings'", "init_fs_encoding"].iter().any(|sign| text.contains(sign));
    lost.then(|| {
        let config = program.parent().and_then(Path::parent).map(|venv| venv.join("pyvenv.cfg"));
        let config = config.map(|c| format!(" (`home =` in {})", c.display())).unwrap_or_default();
        format!(
            "This Python can't find its own files: the Python its venv was made from may have moved or been removed{config}. \
             Check that `{} -c \"import encodings\"` works in a terminal; if it doesn't, make the venv again.",
            program.display()
        )
    })
}

fn log_tail(path: &PathBuf) -> String {
    let log = std::fs::read(path).unwrap_or_default();
    let log = String::from_utf8_lossy(&log);
    let lines: Vec<&str> = log.lines().filter(|line| !line.trim().is_empty()).collect();
    format!("Log: {}\n{}", path.display(), lines[lines.len().saturating_sub(5)..].join("\n"))
}

/// Starts a process that ends with the app, also when the app crashes.
fn spawn(mut command: Command) -> std::io::Result<Child> {
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut command, 0);
    #[cfg(target_os = "linux")]
    {
        use std::os::unix::process::CommandExt;
        use std::sync::mpsc;
        // Linux ends the child with the *thread* that started it, so that has to be one that stays.
        type Job = (Command, mpsc::Sender<std::io::Result<Child>>);
        static STARTER: OnceLock<Mutex<mpsc::Sender<Job>>> = OnceLock::new();
        let starter = STARTER.get_or_init(|| {
            let (sender, jobs) = mpsc::channel::<Job>();
            std::thread::spawn(move || {
                for (mut command, answer) in jobs {
                    let _ = answer.send(command.spawn());
                }
            });
            Mutex::new(sender)
        });
        // SAFETY: prctl is a plain system call and safe between fork and exec.
        unsafe {
            command.pre_exec(|| {
                libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM);
                Ok(())
            });
        }
        let (answer, result) = mpsc::channel();
        let gone = || std::io::Error::other("the starter thread is gone");
        starter.lock().unwrap_or_else(|e| e.into_inner()).send((command, answer)).map_err(|_| gone())?;
        result.recv().map_err(|_| gone())?
    }
    #[cfg(not(target_os = "linux"))]
    {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        command.spawn()
    }
}

/// Asks politely, then insists.
fn end(mut child: Child) {
    #[cfg(unix)]
    {
        // SAFETY: the child hasn't been waited for, so its ID is still its own.
        unsafe { libc::killpg(child.id() as i32, libc::SIGTERM) };
        for _ in 0..50 {
            if !matches!(child.try_wait(), Ok(None)) {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
    let _ = child.kill();
    let _ = child.wait();
}

// ---------------------------------------------------------------------------
// The one the app uses
// ---------------------------------------------------------------------------

static MANAGER: OnceLock<Arc<Manager>> = OnceLock::new();

/// Call once at startup.
pub fn init(manager: Arc<Manager>) {
    if MANAGER.set(manager.clone()).is_ok() {
        tauri::async_runtime::spawn(async move {
            loop {
                tokio::time::sleep(Duration::from_secs(5)).await;
                manager.stop_idle().await;
            }
        });
    }
}

pub fn manager() -> Option<&'static Arc<Manager>> {
    MANAGER.get()
}

/// None without a manager, as in tests.
pub async fn acquire(engine: Engine, urgency: Urgency) -> Result<Option<Lease>, String> {
    match manager() {
        Some(manager) => manager.acquire(engine, urgency).await.map(Some),
        None => Ok(None),
    }
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

    const CARD_MB: u64 = 12_000;

    fn free_port() -> u16 {
        std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port()
    }

    struct Setup {
        manager: Arc<Manager>,
        training: Arc<AtomicBool>,
        specs: HashMap<Engine, Spec>,
        ports: HashMap<Engine, u16>,
        dir: PathBuf,
    }

    fn setup(sizes: [u64; 4]) -> Setup {
        setup_with(sizes, None)
    }

    /// Small web servers stand in for the engines. Each "uses" memory while its port is open.
    /// `llm_layers`: the language model can be split, with this many layers.
    fn setup_with(sizes: [u64; 4], llm_layers: Option<u32>) -> Setup {
        let dir = std::env::temp_dir().join(format!("kotoba-engines-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let ports: HashMap<Engine, u16> = ALL.into_iter().map(|engine| (engine, free_port())).collect();
        let specs: HashMap<Engine, Spec> = ALL
            .into_iter()
            .zip(sizes)
            .map(|(engine, memory_mb)| {
                let port = ports[&engine];
                // A web server that ignores arguments after its port, as a real engine takes -ngl.
                let server = "import sys, http.server as h; h.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), h.SimpleHTTPRequestHandler).serve_forever()";
                let spec = Spec {
                    program: "python3".into(),
                    args: vec!["-c".into(), server.into(), port.to_string()],
                    cpu_args: (engine != Engine::Comfy).then(Vec::new),
                    dir: Some(dir.clone()),
                    env: vec![],
                    memory_mb,
                    log: dir.join(format!("{engine:?}.log")),
                    layers: llm_layers.filter(|_| engine == Engine::Llm),
                };
                (engine, spec)
            })
            .collect();
        let training = Arc::new(AtomicBool::new(false));
        let (for_spec, for_memory, for_training) = (specs.clone(), specs.clone(), training.clone());
        let (memory_ports, health_ports) = (ports.clone(), ports.clone());
        let in_use = move || -> u64 {
            let open = |engine: &Engine| std::net::TcpStream::connect(("127.0.0.1", memory_ports[engine])).is_ok();
            for_memory.iter().filter(|(engine, _)| open(engine)).map(|(_, spec)| spec.memory_mb).sum()
        };
        let taken = training.clone();
        let manager = Manager::new(
            move |engine| Ok(for_spec[&engine].clone()),
            move |engine| format!("http://127.0.0.1:{}/", health_ports[&engine]),
            move || Some(CARD_MB.saturating_sub(in_use() + if taken.load(Ordering::SeqCst) { 8000 } else { 0 })),
            move || for_training.load(Ordering::SeqCst),
            |_| {},
        );
        manager.configure(Config { manage: true, ..Config::default() });
        Setup { manager, training, specs, ports, dir }
    }

    impl Setup {
        fn state(&self, engine: Engine) -> State {
            self.manager.status().into_iter().find(|s| s.engine == engine).unwrap().state
        }
        fn forget_use(&self, engine: Engine) {
            self.manager.lock().slots.get_mut(&engine).unwrap().last_used = Instant::now() - Duration::from_secs(3600);
        }
        fn finish(self) {
            self.manager.stop_all();
            std::fs::remove_dir_all(self.dir).unwrap();
        }
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn starts_on_use_and_stops_when_idle() {
        let s = setup([5500, 7000, 2000, 500]);
        assert_eq!(s.state(Engine::Llm), State::Stopped);
        let lease = s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap();
        assert_eq!(s.state(Engine::Llm), State::Running);
        s.forget_use(Engine::Llm);
        s.manager.stop_idle().await;
        assert_eq!(s.state(Engine::Llm), State::Running, "it is in use");
        drop(lease);
        s.manager.stop_idle().await;
        assert_eq!(s.state(Engine::Llm), State::Running, "it was just used");
        s.forget_use(Engine::Llm);
        s.manager.stop_idle().await;
        assert_eq!(s.state(Engine::Llm), State::Stopped);
        s.finish();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn keeps_what_fits_and_closes_what_is_in_the_way() {
        let s = setup([5500, 7000, 2000, 500]);
        drop(s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap());
        drop(s.manager.acquire(Engine::Voice, Urgency::Now).await.unwrap());
        assert_eq!((s.state(Engine::Llm), s.state(Engine::Voice)), (State::Running, State::Running), "they fit together");
        drop(s.manager.acquire(Engine::Comfy, Urgency::Now).await.unwrap());
        assert_eq!(s.state(Engine::Comfy), State::Running);
        assert_eq!(s.state(Engine::Llm), State::Stopped);
        s.finish();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn waits_for_work_in_progress_and_for_a_pause_in_the_conversation() {
        let s = setup([8000, 8000, 2000, 500]);
        let talking = s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap();
        let manager = s.manager.clone();
        let drawing = tokio::spawn(async move { manager.acquire(Engine::Comfy, Urgency::Background).await });
        tokio::time::sleep(Duration::from_millis(1500)).await;
        assert_eq!(s.state(Engine::Llm), State::Running, "a reply is being written");
        drop(talking);
        tokio::time::sleep(Duration::from_millis(1500)).await;
        assert_eq!(s.state(Engine::Llm), State::Running, "the player may answer any moment");
        // Waiting in the background must not keep others from starting.
        drop(s.manager.acquire(Engine::Voice, Urgency::Now).await.unwrap());
        s.forget_use(Engine::Llm);
        s.forget_use(Engine::Voice);
        let lease = drawing.await.unwrap().unwrap();
        assert_eq!((s.state(Engine::Comfy), s.state(Engine::Llm)), (State::Running, State::Stopped));

        let manager = s.manager.clone();
        let talking = tokio::spawn(async move { manager.acquire(Engine::Llm, Urgency::Now).await });
        tokio::time::sleep(Duration::from_millis(1500)).await;
        assert_eq!(s.state(Engine::Comfy), State::Running, "a picture is being drawn");
        drop(lease);
        drop(talking.await.unwrap().unwrap());
        assert_eq!((s.state(Engine::Comfy), s.state(Engine::Llm)), (State::Stopped, State::Running));
        s.finish();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn never_stops_what_the_player_started() {
        let s = setup([5500, 11_000, 2000, 500]);
        let spec = &s.specs[&Engine::Llm];
        let mut own = Command::new(&spec.program).args(&spec.args).stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap();
        while s.manager.health(Engine::Llm).await != Health::Ready {
            tokio::time::sleep(POLL).await;
        }
        drop(s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap());
        assert_eq!(s.state(Engine::Llm), State::External);
        drop(s.manager.acquire(Engine::Comfy, Urgency::Now).await.unwrap());
        s.forget_use(Engine::Llm);
        s.manager.stop_idle().await;
        s.manager.stop(Engine::Llm).await;
        assert!(matches!(own.try_wait(), Ok(None)), "still running");
        own.kill().unwrap();
        own.wait().unwrap();
        s.finish();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn notices_engines_it_cannot_start() {
        let s = setup([1, 1, 1, 500]);
        let port = s.ports[&Engine::Llm];
        drop(s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap());
        let manager = Manager::new(|_| Err("not set up".into()), move |_| format!("http://127.0.0.1:{port}/"), || None, || false, |_| {});
        manager.refresh().await;
        assert_eq!(manager.status()[0].state, State::External);
        s.manager.stop(Engine::Llm).await;
        drop(manager.acquire(Engine::Llm, Urgency::Now).await.unwrap());
        assert_eq!(manager.status()[0].state, State::Stopped);
        s.finish();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn uses_the_processor_during_training() {
        let s = setup([5500, 7000, 2000, 500]);
        s.training.store(true, Ordering::SeqCst);
        let lease = s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap();
        assert_eq!(s.state(Engine::Llm), State::Running);
        assert_eq!(s.manager.lock().slots[&Engine::Llm].measured_mb, None, "that says nothing about the card");
        drop(lease);
        s.training.store(false, Ordering::SeqCst);
        drop(s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap());
        assert!(!s.manager.lock().slots[&Engine::Llm].on_cpu, "back on the card");
        s.finish();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn splits_a_model_too_big_for_the_card_and_says_so() {
        // 15 GB on a 12 GB card: 40 * (12000 - 600) / 15000 = 30 layers on the card.
        let s = setup_with([15_000, 7000, 2000, 500], Some(40));
        let lease = s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap();
        let status = s.manager.status().into_iter().find(|x| x.engine == Engine::Llm).unwrap();
        assert_eq!(status.state, State::Running);
        assert_eq!(status.placement, Placement::Partial);
        assert_eq!((status.gpu_layers, status.layers), (Some(30), Some(40)));
        assert_eq!(s.manager.lock().slots[&Engine::Llm].measured_mb, None, "split, it says nothing of what it needs");
        // Asked again while it still doesn't fit: kept as it is, not started again.
        let pid = s.manager.lock().slots[&Engine::Llm].child.as_ref().unwrap().id();
        drop(lease);
        drop(s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap());
        assert_eq!(s.manager.lock().slots[&Engine::Llm].child.as_ref().unwrap().id(), pid);
        s.finish();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn runs_on_the_processor_when_almost_nothing_fits() {
        // 200 GB: 2 layers of 40 would fit, not worth it.
        let s = setup_with([200_000, 7000, 2000, 500], Some(40));
        drop(s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap());
        let status = s.manager.status().into_iter().find(|x| x.engine == Engine::Llm).unwrap();
        assert_eq!(status.placement, Placement::Cpu);
        assert_eq!(status.gpu_layers, None);
        s.finish();
    }

    /// A manager of one language model with 40 layers, on a card whose free memory the test sets:
    /// `idle` while it is stopped, `loaded` while it runs.
    struct OneModel {
        manager: Arc<Manager>,
        size: Arc<AtomicU64>,
        idle: Arc<AtomicU64>,
        loaded: Arc<AtomicU64>,
    }

    fn one_model(size: u64, idle: u64, loaded: u64) -> OneModel {
        let port = free_port();
        let [size, idle, loaded] = [size, idle, loaded].map(|n| Arc::new(AtomicU64::new(n)));
        let (for_spec, for_idle, for_loaded) = (size.clone(), idle.clone(), loaded.clone());
        let log = std::env::temp_dir().join(format!("kotoba-model-{}.log", uuid::Uuid::new_v4()));
        let manager = Manager::new(
            move |engine| {
                if engine != Engine::Llm {
                    return Err("not set up".into());
                }
                let server = "import sys, http.server as h; h.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), h.SimpleHTTPRequestHandler).serve_forever()";
                Ok(Spec {
                    program: "python3".into(),
                    args: vec!["-c".into(), server.into(), port.to_string()],
                    cpu_args: Some(vec![]),
                    dir: None,
                    env: vec![],
                    memory_mb: for_spec.load(Ordering::SeqCst),
                    log: log.clone(),
                    layers: Some(40),
                })
            },
            move |_| format!("http://127.0.0.1:{port}/"),
            move || {
                let running = std::net::TcpStream::connect(("127.0.0.1", port)).is_ok();
                Some(if running { &for_loaded } else { &for_idle }.load(Ordering::SeqCst))
            },
            || false,
            |_| {},
        );
        manager.configure(Config { manage: true, ..Config::default() });
        OneModel { manager, size, idle, loaded }
    }

    impl OneModel {
        async fn used(&self) -> (u32, Placement) {
            drop(self.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap());
            let pid = self.manager.lock().slots[&Engine::Llm].child.as_ref().unwrap().id();
            (pid, self.manager.status()[0].placement)
        }
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_split_model_that_takes_less_than_guessed_is_not_restarted_on_every_message() {
        // 30 of 40 layers are guessed at 11250 MB and take only 8000.
        let m = one_model(15_000, 12_000, 4000);
        let first = m.used().await;
        assert_eq!(first.1, Placement::Partial);
        assert_eq!(m.used().await, first, "nothing was freed, so nothing changes");
        // Another program gives back what was missing: now all of it fits.
        m.idle.store(16_000, Ordering::SeqCst);
        m.loaded.store(8000, Ordering::SeqCst);
        assert_eq!(m.used().await.1, Placement::Card);
        m.manager.stop_all();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_lighter_model_is_not_measured_by_the_one_before() {
        let m = one_model(11_000, 12_000, 1000);
        assert_eq!(m.used().await.1, Placement::Card);
        m.manager.stop(Engine::Llm).await;
        m.size.store(5000, Ordering::SeqCst);
        m.idle.store(8000, Ordering::SeqCst);
        assert_eq!(m.used().await.1, Placement::Card, "5 GB fits in 8 GB");
        m.manager.stop_all();
    }

    #[test]
    fn splits_by_what_is_free() {
        let spec = |layers| Spec { program: "x".into(), args: vec![], cpu_args: Some(vec![]), dir: None, env: vec![], memory_mb: 10_000, log: "x".into(), layers };
        assert!(matches!(split(&spec(Some(40)), 10_000, Some(12_000)), Room::Card));
        assert!(matches!(split(&spec(Some(40)), 10_000, Some(5_600)), Room::Partial(20)));
        assert!(matches!(split(&spec(Some(40)), 10_000, Some(700)), Room::CpuOnly));
        assert!(matches!(split(&spec(None), 10_000, Some(5_000)), Room::Card), "can't be split: as before");
        assert!(matches!(split(&spec(Some(40)), 10_000, None), Room::Card), "free memory unknown: as before");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn starts_again_after_a_crash() {
        let s = setup([5500, 7000, 2000, 500]);
        drop(s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap());
        s.manager.lock().slots.get_mut(&Engine::Llm).unwrap().child.as_mut().unwrap().kill().unwrap();
        tokio::time::sleep(Duration::from_millis(200)).await;
        s.manager.stop_idle().await;
        assert_eq!(s.state(Engine::Llm), State::Stopped);
        drop(s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap());
        assert_eq!(s.state(Engine::Llm), State::Running);
        s.finish();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn explains_a_failed_start_and_does_nothing_when_off() {
        let s = setup([1, 1, 1, 500]);
        s.manager.configure(Config::default());
        drop(s.manager.acquire(Engine::Llm, Urgency::Now).await.unwrap());
        assert_eq!(s.state(Engine::Llm), State::Stopped);

        let mut broken = s.specs[&Engine::Llm].clone();
        broken.args = vec!["-c".into(), "raise SystemExit('no such model')".into()];
        let manager = Manager::new(move |_| Ok(broken.clone()), |_| "http://127.0.0.1:9/".into(), || None, || false, |_| {});
        manager.configure(Config { manage: true, ..Config::default() });
        let error = manager.acquire(Engine::Llm, Urgency::Now).await.err().unwrap();
        assert!(error.contains("stopped while starting") && error.contains("no such model"), "{error}");
        assert_eq!(manager.lock().slots[&Engine::Llm].leases, 0);
        s.finish();
    }

    #[test]
    fn says_what_to_do_when_python_cant_find_itself() {
        let log = std::env::temp_dir().join(format!("kotoba-python-{}.log", uuid::Uuid::new_v4()));
        let python = Path::new("/home/robin/comfy/.venv/bin/python");
        std::fs::write(&log, "Fatal Python error: init_fs_encoding: failed to get the Python codec of the filesystem encoding\nModuleNotFoundError: No module named 'encodings'\n").unwrap();
        let said = advice(python, &log).unwrap();
        assert!(said.contains("/home/robin/comfy/.venv/pyvenv.cfg") && said.contains("import encodings"), "{said}");
        std::fs::write(&log, "no such model\n").unwrap();
        assert_eq!(advice(python, &log), None);
        let _ = std::fs::remove_file(log);
    }

    /// A ComfyUI whose main.py imports a package its venv lacks, as after a `git pull`:
    /// asked first, then repaired by itself with autoFix. Needs uv and its package index:
    ///   cargo test repairs_a_comfyui_updated_without_its_packages -- --ignored
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "makes a venv with uv and installs a package into it"]
    async fn repairs_a_comfyui_updated_without_its_packages() {
        let dir = std::env::temp_dir().join(format!("kotoba-comfy-repair-{}", uuid::Uuid::new_v4()));
        let root = dir.join("ComfyUI");
        std::fs::create_dir_all(&root).unwrap();
        assert!(Command::new("uv").args(["venv", "-q"]).arg(dir.join(".venv")).status().unwrap().success());
        let server = "import sys, http.server as h; h.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), h.SimpleHTTPRequestHandler).serve_forever()";
        std::fs::write(root.join("main.py"), format!("import six\n{server}\n")).unwrap();
        std::fs::write(root.join("requirements.txt"), "six\n").unwrap();
        let port = free_port();
        let spec = Spec {
            program: dir.join(".venv/bin/python"),
            args: vec!["main.py".into(), port.to_string()],
            cpu_args: None,
            dir: Some(root.clone()),
            env: vec![],
            memory_mb: 1,
            log: dir.join("logs/comfyui.log"),
            layers: None,
        };
        let manager = Manager::new(move |_| Ok(spec.clone()), move |_| format!("http://127.0.0.1:{port}/"), || None, || false, |_| {});
        manager.configure(Config { manage: true, ..Config::default() });
        let error = manager.acquire(Engine::Comfy, Urgency::Now).await.err().unwrap();
        assert!(error.contains("ComfyUI was updated but its Python packages weren't: six is missing") && error.contains("for ComfyUI: six"), "{error}");

        manager.configure(Config { manage: true, auto_fix: true, ..Config::default() });
        drop(manager.acquire(Engine::Comfy, Urgency::Now).await.unwrap());
        assert_eq!(manager.status().iter().find(|s| s.engine == Engine::Comfy).unwrap().state, State::Running);
        assert!(std::fs::read_to_string(dir.join("logs/comfyui-repair.log")).unwrap().contains("six"));
        manager.stop_all();
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn falls_back_to_the_processor_when_the_card_is_full() {
        let s = setup([1, 1, 1, 1]);
        let port = s.ports[&Engine::Voice];
        // Out of memory on the card; fine with --cpu, which comes last.
        let script = "import sys, http.server, socketserver\n\
if sys.argv[-1] != '--cpu':\n    print('speech: out_of_memory: cannot allocate the weights', flush=True); sys.exit(1)\n\
socketserver.TCPServer(('127.0.0.1', int(sys.argv[1])), http.server.SimpleHTTPRequestHandler).serve_forever()";
        let mut spec = s.specs[&Engine::Voice].clone();
        spec.args = vec!["-c".into(), script.into(), port.to_string()];
        spec.cpu_args = Some(vec!["--cpu".into()]);
        let manager = Manager::new(move |_| Ok(spec.clone()), move |_| format!("http://127.0.0.1:{port}/"), || Some(CARD_MB), || false, |_| {});
        manager.configure(Config { manage: true, ..Config::default() });
        drop(manager.acquire(Engine::Voice, Urgency::Now).await.unwrap());
        assert_eq!(manager.status().iter().find(|st| st.engine == Engine::Voice).unwrap().state, State::Running);
        assert!(manager.lock().slots[&Engine::Voice].on_cpu);
        // And it stays there, instead of failing on the card again for every line.
        drop(manager.acquire(Engine::Voice, Urgency::Now).await.unwrap());
        assert!(manager.lock().slots[&Engine::Voice].on_cpu);
        manager.stop_all();
        s.finish();
    }

    /// The real llama-server and ComfyUI, as configured in src-tauri/.env:
    ///   cargo test live_engines -- --ignored --nocapture
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "starts llama-server and ComfyUI"]
    async fn live_engines() {
        let _ = dotenvy::from_path(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(".env"));
        let dir = std::env::temp_dir().join("kotoba-live-engines");
        let data_dir = dir.clone();
        let manager = Manager::new(move |engine| specs::spec(engine, &data_dir), specs::health_url, specs::free_memory_mb, || false, |_| {});
        manager.configure(Config { manage: true, ..Config::default() });
        for engine in [Engine::Llm, Engine::Comfy, Engine::Llm] {
            let begin = Instant::now();
            let lease = manager.acquire(engine, Urgency::Now).await.unwrap();
            println!("{engine:?} ready after {:.1?}, {:?} MB free", begin.elapsed(), specs::free_memory_mb());
            println!("{:?}", manager.status());
            assert!(manager.status().iter().any(|s| s.engine == engine && s.state == State::Running));
            drop(lease);
        }
        manager.stop_all();
        std::thread::sleep(Duration::from_secs(1));
        println!("stopped, {:?} MB free", specs::free_memory_mb());
    }
}
