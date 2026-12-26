//! The city heard (src/features/world/city/sound.ts): people's voices where
//! they stand, following them as they walk, their footsteps and the noises of
//! the street, heard from the camera. Played here, like every other sound of
//! the app: in the webview, Web Audio needs GStreamer plugins that the
//! AppImage doesn't carry (and many systems don't have), and stays silent.
//!
//! One sound device is open while the city is (closed by `stop`). Every sound
//! is mono, made stereo by a left and a right gain from where it is around the
//! ears (equal-power panning, a little quieter behind) and how far (Web
//! Audio's "inverse" distance model), followed smoothly as things move.

use crate::ai::voice::{self, Line};
use crate::audio;
use rodio::mixer::Mixer;
use rodio::{Decoder, Source};
use std::collections::HashMap;
use std::f32::consts::{FRAC_1_SQRT_2, FRAC_PI_4, TAU};
use std::io::Cursor;
use std::num::NonZero;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, LazyLock, Mutex};
use std::time::Duration;

pub type Point = [f32; 3];

/// Heard up to here, m (the same as the page's).
pub const HEARD: f32 = 30.0;

/// How a sound fades with distance: full up to `reference` m, then as
/// `reference / (reference + rolloff * (d - reference))`, no quieter than at `max`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shape {
    pub reference: f32,
    pub rolloff: f32,
    pub max: f32,
}

pub const VOICE: Shape = Shape { reference: 2.0, rolloff: 1.3, max: HEARD };
pub const STEP: Shape = Shape { reference: 1.0, rolloff: 1.8, max: HEARD };
pub const EFFECT: Shape = Shape { reference: 3.0, rolloff: 1.3, max: HEARD };

/// How much quieter a sound right behind is than one in front (no HRTF here to say so).
const BEHIND: f32 = 0.3;

pub fn attenuation(distance: f32, shape: Shape) -> f32 {
    let d = distance.clamp(shape.reference, shape.max.max(shape.reference));
    shape.reference / (shape.reference + shape.rolloff * (d - shape.reference))
}

/// Where the listener is and which way it looks.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ear {
    pub at: Point,
    pub forward: Point,
}

impl Default for Ear {
    fn default() -> Self {
        Ear { at: [0.0; 3], forward: [0.0, 0.0, -1.0] }
    }
}

fn dot(a: Point, b: Point) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn length(a: Point) -> f32 {
    dot(a, a).sqrt()
}

/// The left and right gains of a sound at `at`, heard by `ear`.
pub fn gains(ear: Ear, at: Point, shape: Shape) -> [f32; 2] {
    let to = [at[0] - ear.at[0], at[1] - ear.at[1], at[2] - ear.at[2]];
    let far = length(to);
    let loud = attenuation(far, shape);
    // Which way is ahead, on the ground: the camera looks down at the street.
    let level = [ear.forward[0], 0.0, ear.forward[2]];
    let ahead = match length(level) {
        l if l > 1e-4 => [level[0] / l, 0.0, level[2] / l],
        _ => [0.0, 0.0, -1.0],
    };
    if far < 1e-3 {
        return [loud * FRAC_1_SQRT_2; 2];
    }
    let way = [to[0] / far, to[1] / far, to[2] / far];
    let right = [-ahead[2], 0.0, ahead[0]];
    let side = dot(way, right).clamp(-1.0, 1.0);
    let front = dot(way, ahead);
    let behind = if front < 0.0 { 1.0 + BEHIND * front } else { 1.0 };
    let angle = (side + 1.0) * FRAC_PI_4;
    [angle.cos() * loud * behind, angle.sin() * loud * behind]
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Voice,
    Step,
    Effect,
}

impl Kind {
    /// At most this many at once: more would be a din (and the voice model makes one or two at a time anyway).
    pub fn cap(self) -> usize {
        match self {
            Kind::Voice => 4,
            Kind::Step => 8,
            Kind::Effect => 6,
        }
    }
}

/// Whether one more of `kind` may play beside `playing`.
pub fn has_room(playing: impl IntoIterator<Item = Kind>, kind: Kind) -> bool {
    playing.into_iter().filter(|k| *k == kind).count() < kind.cap()
}

/// A mono sound.
#[derive(Clone, Debug, PartialEq)]
pub struct Mono {
    pub rate: u32,
    pub samples: Vec<f32>,
}

impl Mono {
    pub fn duration(&self) -> Duration {
        Duration::from_secs_f64(self.samples.len() as f64 / self.rate.max(1) as f64)
    }
}

/// A gain pair that can be changed while it plays.
pub struct Gains([AtomicU32; 2]);

impl Gains {
    pub fn new(gains: [f32; 2]) -> Self {
        Gains([AtomicU32::new(gains[0].to_bits()), AtomicU32::new(gains[1].to_bits())])
    }
    pub fn set(&self, gains: [f32; 2]) {
        self.0[0].store(gains[0].to_bits(), Ordering::Relaxed);
        self.0[1].store(gains[1].to_bits(), Ordering::Relaxed);
    }
    pub fn get(&self) -> [f32; 2] {
        [f32::from_bits(self.0[0].load(Ordering::Relaxed)), f32::from_bits(self.0[1].load(Ordering::Relaxed))]
    }
}

/// Bumped to stop everything (leaving the page).
static STOPS: AtomicU64 = AtomicU64::new(0);
/// Bumped to stop the voices (someone was interrupted).
static HUSHES: AtomicU64 = AtomicU64::new(0);
/// The player's voice volume, 0 to 1.
static VOLUME: AtomicU32 = AtomicU32::new(0x3f80_0000); // 1.0

fn volume() -> f32 {
    f32::from_bits(VOLUME.load(Ordering::Relaxed))
}

pub fn set_volume(volume: f32) {
    VOLUME.store(volume.clamp(0.0, 1.0).to_bits(), Ordering::Relaxed);
}

/// Said when a sound has ended or was dropped.
struct End {
    ended: Arc<AtomicBool>,
    tell: Option<tokio::sync::oneshot::Sender<()>>,
}

impl Drop for End {
    fn drop(&mut self) {
        self.ended.store(true, Ordering::SeqCst);
        if let Some(tell) = self.tell.take() {
            let _ = tell.send(());
        }
    }
}

/// A mono sound, played in stereo with gains that follow `gains` (smoothed over ~30 ms).
pub struct Placed {
    samples: Vec<f32>,
    at: usize,
    rate: NonZero<u32>,
    gains: Arc<Gains>,
    now: [f32; 2],
    smooth: f32,
    right: Option<f32>,
    since: Since,
    _end: End,
}

impl Placed {
    fn new(sound: Mono, gains: Arc<Gains>, since: Since, end: End) -> Self {
        let rate = NonZero::new(sound.rate.max(1)).expect("not zero");
        let now = gains.get().map(|g| g * volume());
        let smooth = 1.0 - (-1.0 / (0.03 * rate.get() as f32)).exp();
        Placed { samples: sound.samples, at: 0, rate, gains, now, smooth, right: None, since, _end: end }
    }

}

impl Iterator for Placed {
    type Item = rodio::Sample;

    fn next(&mut self) -> Option<Self::Item> {
        if let Some(right) = self.right.take() {
            return Some(right);
        }
        if self.at.is_multiple_of(64) && self.since.passed() {
            return None;
        }
        let sample = *self.samples.get(self.at)?;
        self.at += 1;
        let target = self.gains.get();
        let volume = volume();
        for (now, target) in self.now.iter_mut().zip(target) {
            *now += (target * volume - *now) * self.smooth;
        }
        self.right = Some(sample * self.now[1]);
        Some(sample * self.now[0])
    }
}

impl Source for Placed {
    fn current_span_len(&self) -> Option<usize> {
        None
    }
    fn channels(&self) -> rodio::ChannelCount {
        NonZero::new(2).expect("two")
    }
    fn sample_rate(&self) -> rodio::SampleRate {
        self.rate
    }
    fn total_duration(&self) -> Option<Duration> {
        Some(Duration::from_secs_f64(self.samples.len() as f64 / self.rate.get() as f64))
    }
}

/// Something playing, and where.
struct Emitter {
    kind: Kind,
    /// A voice: the page's id for it, whose position `update` gives.
    id: Option<u64>,
    at: Point,
    shape: Shape,
    gains: Arc<Gains>,
    ended: Arc<AtomicBool>,
}

struct Device {
    mixer: Mixer,
    close: mpsc::Sender<()>,
}

#[derive(Default)]
struct City {
    device: Option<Device>,
    ear: Ear,
    /// Where the voices being made or played are, by id.
    voices: HashMap<u64, Point>,
    playing: Vec<Emitter>,
}

static CITY: LazyLock<Mutex<City>> = LazyLock::new(|| Mutex::new(City::default()));

fn city() -> std::sync::MutexGuard<'static, City> {
    CITY.lock().unwrap_or_else(|e| e.into_inner())
}

/// The device, opened on a thread of its own (it can't move between threads),
/// and kept open until `stop`.
fn open() -> Result<Device, String> {
    let (opened, mixer) = mpsc::channel();
    let (close, closing) = mpsc::channel::<()>();
    std::thread::spawn(move || match audio::open_device() {
        Ok(device) => {
            let _ = opened.send(Ok(device.mixer().clone()));
            let _ = closing.recv();
            drop(device);
        }
        Err(e) => drop(opened.send(Err(e))),
    });
    let mixer = mixer.recv().map_err(|e| e.to_string())??;
    Ok(Device { mixer, close })
}

/// When a sound was asked for: it isn't played if the city was stopped since
/// (or, for a voice, hushed).
#[derive(Clone, Copy)]
struct Since {
    stops: u64,
    hushes: Option<u64>,
}

impl Since {
    fn now(voice: bool) -> Self {
        Since { stops: STOPS.load(Ordering::SeqCst), hushes: voice.then(|| HUSHES.load(Ordering::SeqCst)) }
    }
    fn passed(self) -> bool {
        STOPS.load(Ordering::SeqCst) != self.stops || self.hushes.is_some_and(|h| HUSHES.load(Ordering::SeqCst) != h)
    }
}

/// Plays `sound` at `at`, unless there are enough of its kind already or
/// `since` has passed. `tell`: when it has ended.
fn start(kind: Kind, id: Option<u64>, at: Point, shape: Shape, sound: Mono, tell: Option<tokio::sync::oneshot::Sender<()>>, since: Since) -> Result<bool, String> {
    let mut city = city();
    if since.passed() {
        return Ok(false);
    }
    city.playing.retain(|e| !e.ended.load(Ordering::SeqCst));
    if !has_room(city.playing.iter().map(|e| e.kind), kind) {
        return Ok(false);
    }
    if city.device.is_none() {
        city.device = Some(open()?);
    }
    let at = id.and_then(|id| city.voices.get(&id).copied()).unwrap_or(at);
    let gains = Arc::new(Gains::new(gains(city.ear, at, shape)));
    let ended = Arc::new(AtomicBool::new(false));
    let placed = Placed::new(sound, gains.clone(), since, End { ended: ended.clone(), tell });
    city.device.as_ref().expect("opened").mixer.add(placed);
    city.playing.push(Emitter { kind, id, at, shape, gains, ended });
    Ok(true)
}

/// The listener moved, and the people speaking: `voices` are where the voices
/// being made or played are now. Called a few times a second.
pub fn update(ear: Ear, voices: Vec<(u64, Point)>) {
    let mut city = city();
    city.ear = ear;
    city.voices = voices.into_iter().collect();
    let City { playing, voices, .. } = &mut *city;
    playing.retain(|e| !e.ended.load(Ordering::SeqCst));
    for emitter in playing.iter_mut() {
        if let Some(at) = emitter.id.and_then(|id| voices.get(&id)) {
            emitter.at = *at;
        }
        emitter.gains.set(gains(ear, emitter.at, emitter.shape));
    }
}

/// Silence below this, at the ends of a spoken part.
const SILENCE: f32 = 0.012;
const KEEP_MS: u32 = 40;
/// Between the parts of one line.
const BETWEEN_MS: u32 = 90;

/// The parts of a line as one mono sound: trimmed of the voice model's
/// padding, a breath between them.
pub fn joined(parts: Vec<Vec<u8>>) -> Result<Mono, String> {
    let mut out = Mono { rate: 0, samples: vec![] };
    for wav in parts {
        let sound = Decoder::new_wav(Cursor::new(wav)).map_err(|e| format!("The voice server sent sound that can't be read: {e}"))?;
        let (channels, rate) = (sound.channels().get() as usize, sound.sample_rate().get());
        let samples: Vec<f32> = sound.collect();
        let keep = audio::trim_silence(&samples, channels, rate, SILENCE, KEEP_MS);
        let mono: Vec<f32> = samples[keep].chunks(channels).map(|frame| frame.iter().sum::<f32>() / channels as f32).collect();
        if out.rate == 0 {
            out.rate = rate;
        } else {
            out.samples.extend(std::iter::repeat_n(0.0, out.rate as usize * BETWEEN_MS as usize / 1000));
        }
        out.samples.extend(resample(&mono, rate, out.rate));
    }
    Ok(out)
}

/// Linear resampling, for a part at another rate than the first (they never are, so far).
pub fn resample(samples: &[f32], from: u32, to: u32) -> Vec<f32> {
    if from == to || samples.is_empty() {
        return samples.to_vec();
    }
    let n = (samples.len() as u64 * to as u64 / from as u64) as usize;
    (0..n)
        .map(|i| {
            let x = i as f64 * from as f64 / to as f64;
            let (k, t) = (x as usize, (x.fract()) as f32);
            let a = samples[k.min(samples.len() - 1)];
            let b = samples[(k + 1).min(samples.len() - 1)];
            a + (b - a) * t
        })
        .collect()
}

/// Says `lines` (the parts of what someone says) at `at`, following voice `id`
/// as `update` moves it. Made by the voice server (ai::voice holds an engine
/// lease while it makes them; the page has usually had them made already, so
/// this finds them ready). Returns when it has been heard, or at once with
/// false if it can't be played: too many voices, hushed, or left.
pub async fn say(id: u64, lines: Vec<Line>, at: Point) -> Result<bool, String> {
    let since = Since::now(true);
    let mut parts = Vec::with_capacity(lines.len());
    for line in &lines {
        parts.push(voice::speak(line).await?);
        if since.passed() {
            return Ok(false);
        }
    }
    let sound = tauri::async_runtime::spawn_blocking(move || joined(parts)).await.map_err(|e| e.to_string())??;
    let heard_for = sound.duration();
    let (tell, told) = tokio::sync::oneshot::channel();
    let started = tauri::async_runtime::spawn_blocking(move || start(Kind::Voice, Some(id), at, VOICE, sound, Some(tell), since))
        .await
        .map_err(|e| e.to_string())??;
    if started {
        // A device that never asks for sound mustn't keep the page waiting.
        let _ = tokio::time::timeout(heard_for + Duration::from_secs(3), told).await;
    }
    Ok(started)
}

/// A footstep at `at`, `loud` 0 to 1.
pub fn footstep(at: Point, loud: f32) -> Result<(), String> {
    let mut seed = next_seed();
    let pitch = 0.8 + random(&mut seed) * 0.5;
    start(Kind::Step, None, at, STEP, step_sound(loud.clamp(0.0, 1.0) * 0.35, pitch, seed), None, Since::now(false)).map(drop)
}

/// A noise of the street at `at`: honk, thud, clang, coin, knock or can.
pub fn effect(kind: &str, at: Point) -> Result<(), String> {
    let sound = effect_sound(kind).ok_or_else(|| format!("There is no city sound called {kind}."))?;
    start(Kind::Effect, None, at, EFFECT, sound, None, Since::now(false)).map(drop)
}

/// Stops the voices (someone was interrupted).
pub fn hush() {
    HUSHES.fetch_add(1, Ordering::SeqCst);
}

/// Stops everything and closes the device: the page was left.
pub fn stop() {
    let mut city = city();
    STOPS.fetch_add(1, Ordering::SeqCst);
    HUSHES.fetch_add(1, Ordering::SeqCst);
    city.playing.clear();
    city.voices.clear();
    if let Some(device) = city.device.take() {
        let _ = device.close.send(());
    }
}

/// The rate the city's own sounds are made at.
pub const RATE: u32 = 24_000;

static SEEDS: AtomicU64 = AtomicU64::new(0x9e37_79b9_7f4a_7c15);

fn next_seed() -> u64 {
    let time = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(0);
    (SEEDS.fetch_add(0x9e37_79b9_7f4a_7c15, Ordering::Relaxed) ^ time) | 1
}

/// 0 to 1 (xorshift).
fn random(seed: &mut u64) -> f32 {
    *seed ^= *seed << 13;
    *seed ^= *seed >> 7;
    *seed ^= *seed << 17;
    (*seed >> 40) as f32 / (1u64 << 24) as f32
}

/// A footstep: a short scuff of filtered noise, `pitch` times as quick.
pub fn step_sound(level: f32, pitch: f32, mut seed: u64) -> Mono {
    let length = (RATE as f32 * 0.07 / pitch.max(0.1)) as usize;
    let attack = (40.0 / pitch.max(0.1)) as usize;
    let mut low = 0.0f32;
    let samples = (0..length)
        .map(|i| {
            let fade = (-(i as f32) / length as f32 * 7.0).exp();
            low += (random(&mut seed) * 2.0 - 1.0 - low) * 0.25 * pitch.min(2.0);
            low * fade * (if i < attack { i as f32 / attack as f32 } else { 1.0 }) * level
        })
        .collect();
    Mono { rate: RATE, samples }
}

#[derive(Clone, Copy)]
enum Wave {
    Sine,
    Triangle,
    Saw,
    Square,
}

/// A note added into `out`: from `from` s for `length` s, its pitch sliding to
/// `slide` times `freq`, rising in 10 ms to `level` then dying away (as Web
/// Audio's ramps did).
fn tone(out: &mut Vec<f32>, wave: Wave, freq: f32, from: f32, length: f32, level: f32, slide: f32) {
    let start = (from * RATE as f32) as usize;
    let frames = (length * RATE as f32) as usize;
    if out.len() < start + frames {
        out.resize(start + frames, 0.0);
    }
    let attack = 0.01f32;
    let mut phase = 0.0f32;
    for i in 0..frames {
        let t = i as f32 / RATE as f32;
        let f = freq * slide.powf(t / length);
        phase = (phase + f / RATE as f32).fract();
        let value = match wave {
            Wave::Sine => (phase * TAU).sin(),
            Wave::Triangle => 1.0 - 4.0 * (phase - 0.5).abs(),
            Wave::Saw => 2.0 * phase - 1.0,
            Wave::Square => {
                if phase < 0.5 {
                    1.0
                } else {
                    -1.0
                }
            }
        };
        let gain = if t < attack { level * t / attack } else { level * (0.001 / level).powf((t - attack) / (length - attack)) };
        out[start + i] += value * gain;
    }
}

/// The street's noises, made here.
pub fn effect_sound(kind: &str) -> Option<Mono> {
    use Wave::*;
    let mut out = Vec::new();
    match kind {
        // Two short blasts of a car horn.
        "honk" => {
            for at in [0.0, 0.32] {
                tone(&mut out, Saw, 415.0, at, 0.22, 0.18, 1.0);
                tone(&mut out, Saw, 523.0, at, 0.22, 0.12, 1.0);
            }
        }
        "clang" => {
            tone(&mut out, Triangle, 620.0, 0.0, 0.9, 0.25, 0.97);
            tone(&mut out, Sine, 1480.0, 0.0, 0.5, 0.12, 0.99);
        }
        "thud" => tone(&mut out, Sine, 110.0, 0.0, 0.18, 0.5, 0.5),
        "coin" => {
            tone(&mut out, Sine, 2100.0, 0.0, 0.25, 0.15, 1.0);
            tone(&mut out, Sine, 2800.0, 0.08, 0.3, 0.12, 1.0);
        }
        "knock" => {
            for at in [0.0, 0.18, 0.36] {
                tone(&mut out, Square, 180.0, at, 0.06, 0.2, 0.6);
            }
        }
        "can" => {
            tone(&mut out, Triangle, 1300.0, 0.0, 0.15, 0.18, 0.8);
            tone(&mut out, Triangle, 900.0, 0.09, 0.12, 0.12, 0.8);
        }
        _ => return None,
    }
    out.extend(std::iter::repeat_n(0.0, RATE as usize / 20));
    Some(Mono { rate: RATE, samples: out })
}

#[cfg(test)]
mod tests {
    use super::*;

    const EAR: Ear = Ear { at: [0.0, 1.6, 0.0], forward: [0.0, -0.3, -1.0] };

    #[test]
    fn fades_with_distance_as_web_audio_did() {
        assert_eq!(attenuation(0.5, VOICE), 1.0);
        assert_eq!(attenuation(2.0, VOICE), 1.0);
        assert!((attenuation(10.0, VOICE) - 2.0 / (2.0 + 1.3 * 8.0)).abs() < 1e-6);
        // No quieter than at the edge of hearing.
        assert_eq!(attenuation(100.0, VOICE), attenuation(HEARD, VOICE));
        let steps: Vec<f32> = [1.0, 3.0, 6.0, 12.0].iter().map(|&d| attenuation(d, STEP)).collect();
        assert!(steps.windows(2).all(|w| w[1] < w[0]), "{steps:?}");
    }

    #[test]
    fn hears_each_side_in_its_own_ear() {
        // Looking down -z: +x is on the right.
        let [l, r] = gains(EAR, [5.0, 1.6, 0.0], VOICE);
        assert!(r > 0.0 && l.abs() < 1e-4, "right: {l} {r}");
        let [l, r] = gains(EAR, [-5.0, 1.6, 0.0], VOICE);
        assert!(l > 0.0 && r.abs() < 1e-4, "left: {l} {r}");
        // Straight ahead: the same in both, at equal power.
        let [l, r] = gains(EAR, [0.0, 1.6, -2.0], VOICE);
        assert!((l - r).abs() < 1e-5 && (l * l + r * r - 1.0).abs() < 1e-4, "{l} {r}");
        // Turned round, the sides swap.
        let back = Ear { forward: [0.0, 0.0, 1.0], ..EAR };
        let [l, r] = gains(back, [5.0, 1.6, 0.0], VOICE);
        assert!(l > r);
        // Behind is a little quieter than in front, at the same distance.
        let ahead = gains(EAR, [0.0, 1.6, -6.0], VOICE);
        let behind = gains(EAR, [0.0, 1.6, 6.0], VOICE);
        assert!(behind[0] < ahead[0] && behind[0] > ahead[0] * 0.6);
        // Right where the listener is: centred, not NaN.
        let [l, r] = gains(EAR, EAR.at, STEP);
        assert!(l.is_finite() && (l - r).abs() < 1e-6);
        // Looking straight down: still an answer.
        let down = Ear { forward: [0.0, -1.0, 0.0], ..EAR };
        assert!(gains(down, [3.0, 0.0, 0.0], STEP).iter().all(|g| g.is_finite()));
    }

    #[test]
    fn caps_what_plays_at_once() {
        let voices = vec![Kind::Voice; 3];
        assert!(has_room(voices.clone(), Kind::Voice));
        assert!(!has_room(vec![Kind::Voice; 4], Kind::Voice));
        // Other kinds don't count against it.
        let mixed = [vec![Kind::Step; 8], voices].concat();
        assert!(has_room(mixed.clone(), Kind::Voice));
        assert!(!has_room(mixed.clone(), Kind::Step));
        assert!(has_room(mixed, Kind::Effect));
    }

    fn end() -> (End, Arc<AtomicBool>, tokio::sync::oneshot::Receiver<()>) {
        let ended = Arc::new(AtomicBool::new(false));
        let (tell, told) = tokio::sync::oneshot::channel();
        (End { ended: ended.clone(), tell: Some(tell) }, ended, told)
    }

    #[test]
    fn plays_a_mono_sound_in_stereo_with_its_gains() {
        let sound = Mono { rate: 1000, samples: vec![0.5; 400] };
        let gains = Arc::new(Gains::new([0.2, 0.8]));
        let (end, ended, mut told) = end();
        let mut placed = Placed::new(sound, gains.clone(), Since::now(false), end);
        assert_eq!(placed.channels().get(), 2);
        let first: Vec<f32> = placed.by_ref().take(200).collect();
        assert!((first[0] - 0.1).abs() < 1e-4 && (first[1] - 0.4).abs() < 1e-4, "{:?}", &first[..2]);
        // Moved: the gains follow, smoothly.
        gains.set([0.8, 0.2]);
        let rest: Vec<f32> = placed.collect();
        assert_eq!(first.len() + rest.len(), 800);
        let (l, r) = (rest[rest.len() - 2], rest[rest.len() - 1]);
        assert!((l - 0.4).abs() < 0.01 && (r - 0.1).abs() < 0.01, "{l} {r}");
        // No jump: one frame to the next changes little.
        assert!(rest.chunks(2).zip(rest.chunks(2).skip(1)).all(|(a, b)| (a[0] - b[0]).abs() < 0.02), "a jump");
        assert!(ended.load(Ordering::SeqCst));
        assert!(told.try_recv().is_ok());
    }

    #[test]
    fn stops_when_the_city_was_left() {
        let sound = Mono { rate: 1000, samples: vec![0.5; 400] };
        let (end, ended, _told) = end();
        let stale = Since { stops: STOPS.load(Ordering::SeqCst).wrapping_add(1), hushes: None };
        let placed = Placed::new(sound, Arc::new(Gains::new([1.0, 1.0])), stale, end);
        assert_eq!(placed.count(), 0);
        assert!(ended.load(Ordering::SeqCst));
    }

    #[test]
    fn makes_footsteps_and_the_street_noises() {
        let step = step_sound(0.35, 1.0, 12345);
        assert_eq!(step.samples.len(), (RATE as f32 * 0.07) as usize);
        let peak = step.samples.iter().fold(0.0f32, |m, s| m.max(s.abs()));
        assert!(peak > 0.01 && peak <= 0.35, "{peak}");
        assert!(step_sound(0.35, 1.3, 1).samples.len() < step.samples.len());
        for kind in ["honk", "thud", "clang", "coin", "knock", "can"] {
            let sound = effect_sound(kind).unwrap();
            let peak = sound.samples.iter().fold(0.0f32, |m, s| m.max(s.abs()));
            assert!(peak > 0.05 && peak < 1.0, "{kind}: {peak}");
            assert!(sound.duration() > Duration::from_millis(100) && sound.duration() < Duration::from_secs(2), "{kind}");
            // It dies away: the last 50 ms are near silence.
            assert!(sound.samples[sound.samples.len() - 1000..].iter().all(|s| s.abs() < 0.01), "{kind}");
        }
        assert!(effect_sound("bark").is_none());
    }

    fn wav(rate: u32, samples: &[i16]) -> Vec<u8> {
        let data: Vec<u8> = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
        let mut wav = b"RIFF".to_vec();
        wav.extend((36 + data.len() as u32).to_le_bytes());
        wav.extend(b"WAVEfmt \x10\0\0\0\x01\0\x01\0");
        wav.extend(rate.to_le_bytes());
        wav.extend((rate * 2).to_le_bytes());
        wav.extend(b"\x02\0\x10\0data");
        wav.extend((data.len() as u32).to_le_bytes());
        wav.extend(data);
        wav
    }

    #[test]
    fn joins_the_parts_of_a_line_trimmed_with_a_breath_between() {
        // 1 s of silence round 0.5 s of sound, twice.
        let part: Vec<i16> = [vec![0i16; 1000], vec![16000; 500], vec![0; 1000]].concat();
        let both = joined(vec![wav(1000, &part), wav(1000, &part)]).unwrap();
        assert_eq!(both.rate, 1000);
        // Each part: 500 of sound and 40 either side; 90 between.
        assert_eq!(both.samples.len(), 2 * (500 + 80) + 90);
        // A part at another rate is brought to the first's: 1160 samples at 2 kHz are 580 at 1 kHz.
        let fast: Vec<i16> = [vec![0i16; 100], vec![16000; 1000], vec![0; 100]].concat();
        assert_eq!(joined(vec![wav(1000, &part), wav(2000, &fast)]).unwrap().samples.len(), 580 + 90 + 580);
        assert!(joined(vec![b"{}".to_vec()]).is_err());
    }

    /// On the real device, heard from the left then the right: cargo test live_city_sound -- --ignored
    #[test]
    #[ignore = "needs a sound device"]
    fn live_city_sound() {
        update(Ear::default(), vec![]);
        for x in [-6.0, 6.0] {
            for _ in 0..4 {
                footstep([x, 0.0, -2.0], 1.0).unwrap();
                std::thread::sleep(Duration::from_millis(350));
            }
            effect("honk", [x, 1.0, -2.0]).unwrap();
            std::thread::sleep(Duration::from_millis(900));
        }
        stop();
    }

    #[test]
    fn resamples_linearly() {
        assert_eq!(resample(&[0.0, 1.0], 1, 1), vec![0.0, 1.0]);
        assert_eq!(resample(&[0.0, 1.0, 0.0, -1.0], 2, 4), vec![0.0, 0.5, 1.0, 0.5, 0.0, -0.5, -1.0, -1.0]);
        assert_eq!(resample(&[0.0; 100], 4, 1).len(), 25);
    }
}
