//! The sound of a place, behind a story: a café's murmur and clinking cups,
//! a train's rumble and the clack of its wheels, birds in a park, rain.
//! Made as it plays, so there are no recordings to ship or download: the
//! crowd is a few "talkers", each noise shaped by two formants that glide
//! from vowel to vowel, a syllable at a time, far enough away (low-passed,
//! in a small room) that nothing they say can be made out. Quieter while a
//! voice speaks, so the story is always heard over it.

use rodio::{DeviceSinkBuilder, Player, Source};
use std::f32::consts::{PI, TAU};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::Mutex;
use std::time::Duration;

const RATE: u32 = 32_000;
/// How much quieter it gets under a voice.
const DUCK: f32 = 0.45;
const FADE: Duration = Duration::from_millis(900);

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Kind {
    Cafe,
    Crowd,
    Classroom,
    Train,
    Street,
    Park,
    Rain,
    Beach,
    Night,
}

impl Kind {
    pub fn parse(name: &str) -> Option<Kind> {
        Some(match name {
            "cafe" => Kind::Cafe,
            "crowd" => Kind::Crowd,
            "classroom" => Kind::Classroom,
            "train" => Kind::Train,
            "street" => Kind::Street,
            "park" => Kind::Park,
            "rain" => Kind::Rain,
            "beach" => Kind::Beach,
            "night" => Kind::Night,
            _ => return None,
        })
    }
}

// ---------------------------------------------------------------------------
// Playing it
// ---------------------------------------------------------------------------

enum Command {
    Volume(f32),
    Stop,
}

/// The one ambience playing, if any: its thread owns the sound device.
static CONTROL: Mutex<Option<Sender<Command>>> = Mutex::new(None);

/// Starts the sound of a place, instead of what plays now. Returns at once.
pub fn play(kind: Kind, volume: f32) {
    stop();
    let (send, receive) = mpsc::channel();
    *CONTROL.lock().unwrap_or_else(|e| e.into_inner()) = Some(send);
    std::thread::spawn(move || {
        if let Err(err) = run(kind, volume, receive) {
            eprintln!("[ambience] {err}");
        }
    });
}

pub fn set_volume(volume: f32) {
    if let Some(control) = CONTROL.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        let _ = control.send(Command::Volume(volume));
    }
}

/// Fades out what plays. Returns at once.
pub fn stop() {
    if let Some(control) = CONTROL.lock().unwrap_or_else(|e| e.into_inner()).take() {
        let _ = control.send(Command::Stop);
    }
}

fn run(kind: Kind, volume: f32, commands: Receiver<Command>) -> Result<(), String> {
    let mut device = DeviceSinkBuilder::open_default_sink().map_err(|e| format!("Couldn't open the sound device: {e}"))?;
    device.log_on_drop(false);
    let player = Player::connect_new(device.mixer());
    player.set_volume(0.0);
    player.append(Ambience::new(kind, 0x9E37_79B9 ^ kind as u64));
    let mut wanted = volume.clamp(0.0, 1.0);
    let mut now = 0.0f32;
    let step = Duration::from_millis(40);
    // Up to speed in FADE; down under a voice a little faster.
    let rise = step.as_secs_f32() / FADE.as_secs_f32();
    loop {
        match commands.recv_timeout(step) {
            Ok(Command::Volume(v)) => wanted = v.clamp(0.0, 1.0),
            Ok(Command::Stop) | Err(RecvTimeoutError::Disconnected) => break,
            Err(RecvTimeoutError::Timeout) => {}
        }
        let target = wanted * if crate::audio::voice_heard_within(250) { DUCK } else { 1.0 };
        now += (target - now).clamp(-rise * 1.5, rise);
        player.set_volume(now);
    }
    // Out softly.
    while now > 0.001 {
        now = (now - rise * 1.5).max(0.0);
        player.set_volume(now);
        std::thread::sleep(step);
    }
    player.stop();
    Ok(())
}

// ---------------------------------------------------------------------------
// Making it
// ---------------------------------------------------------------------------

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    /// 0 to 1.
    fn unit(&mut self) -> f32 {
        (self.next() >> 40) as f32 / (1u64 << 24) as f32
    }
    /// -1 to 1.
    fn signed(&mut self) -> f32 {
        self.unit() * 2.0 - 1.0
    }
    fn range(&mut self, low: f32, high: f32) -> f32 {
        low + (high - low) * self.unit()
    }
}

#[derive(Clone, Copy)]
enum Filter {
    Low,
    High,
    Band,
}

/// A second-order filter (the Audio EQ Cookbook's).
#[derive(Clone, Copy, Default)]
struct Biquad {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    x1: f32,
    x2: f32,
    y1: f32,
    y2: f32,
}

impl Biquad {
    fn new(kind: Filter, freq: f32, q: f32) -> Self {
        let mut filter = Biquad::default();
        filter.set(kind, freq, q);
        filter
    }
    fn set(&mut self, kind: Filter, freq: f32, q: f32) {
        let w = TAU * freq.clamp(20.0, RATE as f32 * 0.45) / RATE as f32;
        let (sin, cos) = w.sin_cos();
        let alpha = sin / (2.0 * q);
        let (b0, b1, b2) = match kind {
            Filter::Low => ((1.0 - cos) / 2.0, 1.0 - cos, (1.0 - cos) / 2.0),
            Filter::High => ((1.0 + cos) / 2.0, -(1.0 + cos), (1.0 + cos) / 2.0),
            Filter::Band => (alpha, 0.0, -alpha),
        };
        let a0 = 1.0 + alpha;
        (self.b0, self.b1, self.b2, self.a1, self.a2) = (b0 / a0, b1 / a0, b2 / a0, -2.0 * cos / a0, (1.0 - alpha) / a0);
    }
    fn run(&mut self, x: f32) -> f32 {
        let y = self.b0 * x + self.b1 * self.x1 + self.b2 * self.x2 - self.a1 * self.y1 - self.a2 * self.y2;
        (self.x2, self.x1, self.y2, self.y1) = (self.x1, x, self.y1, y);
        y
    }
}

/// Noise with more low than high, as most of the world sounds.
#[derive(Default)]
struct Pink([f32; 3]);

impl Pink {
    fn run(&mut self, white: f32) -> f32 {
        let b = &mut self.0;
        b[0] = 0.99765 * b[0] + white * 0.0990460;
        b[1] = 0.96300 * b[1] + white * 0.2965164;
        b[2] = 0.57000 * b[2] + white * 1.0526913;
        (b[0] + b[1] + b[2] + white * 0.1848) * 0.22
    }
}

/// A noise with even more low: rumble, the sea.
#[derive(Default)]
struct Brown(f32);

impl Brown {
    fn run(&mut self, white: f32) -> f32 {
        self.0 = (self.0 + white * 0.02) * 0.998;
        self.0 * 3.5
    }
}

/// Vowels, as their first two formants (Hz).
const VOWELS: [(f32, f32); 6] = [(800.0, 1200.0), (400.0, 2000.0), (300.0, 2300.0), (450.0, 800.0), (325.0, 700.0), (500.0, 1500.0)];

/// Someone talking, too far away to be understood.
struct Talker {
    level: f32,
    base: f32,
    pitch: f32,
    phase: f32,
    formants: (f32, f32),
    aim: (f32, f32),
    talking: bool,
    left: u32,
    syllable: u32,
    syllable_len: u32,
    envelope: f32,
    count: u32,
    f1: Biquad,
    f2: Biquad,
}

impl Talker {
    fn new(rng: &mut Rng, level: f32) -> Self {
        // Men and women, at their own pitch.
        let base = if rng.unit() < 0.5 { rng.range(95.0, 140.0) } else { rng.range(175.0, 250.0) };
        Talker {
            level,
            base,
            pitch: base,
            phase: 0.0,
            formants: VOWELS[0],
            aim: VOWELS[0],
            talking: false,
            // Everyone starts at a different moment.
            left: (rng.range(0.0, 2.5) * RATE as f32) as u32,
            syllable: 0,
            syllable_len: 1,
            envelope: 0.0,
            count: 0,
            f1: Biquad::new(Filter::Band, 500.0, 6.0),
            f2: Biquad::new(Filter::Band, 1500.0, 8.0),
        }
    }

    fn next(&mut self, rng: &mut Rng) -> f32 {
        if self.left == 0 {
            // A phrase, then a pause.
            self.talking = !self.talking;
            self.left = (if self.talking { rng.range(1.2, 4.5) } else { rng.range(0.3, 2.2) } * RATE as f32) as u32;
        }
        self.left -= 1;
        if self.talking && self.syllable == 0 {
            self.syllable_len = (rng.range(0.11, 0.27) * RATE as f32) as u32;
            self.syllable = self.syllable_len;
            self.aim = VOWELS[(rng.next() % VOWELS.len() as u64) as usize];
            self.pitch = self.base * rng.range(0.88, 1.18);
        }
        let shape = if self.talking && self.syllable > 0 {
            self.syllable -= 1;
            let at = 1.0 - self.syllable as f32 / self.syllable_len as f32;
            (at * PI).sin().max(0.0).powf(0.7)
        } else {
            0.0
        };
        self.envelope += (shape - self.envelope) * 0.004;
        // The mouth moves from one vowel to the next, not at once.
        self.formants.0 += (self.aim.0 - self.formants.0) * 0.0015;
        self.formants.1 += (self.aim.1 - self.formants.1) * 0.0015;
        self.count += 1;
        if self.count % 32 == 0 {
            self.f1.set(Filter::Band, self.formants.0, 5.0);
            self.f2.set(Filter::Band, self.formants.1, 7.0);
        }
        self.phase = (self.phase + self.pitch * (1.0 + rng.signed() * 0.01) / RATE as f32).fract();
        let voiced = 1.0 - 2.0 * self.phase;
        let source = voiced * 0.55 + rng.signed() * 0.45;
        (self.f1.run(source) + self.f2.run(source) * 0.7) * self.envelope * self.level
    }
}

/// A sound that happens now and then: a cup, a wheel on a rail joint, a bird.
enum Event {
    /// Ringing partials: (frequency, amplitude), decaying.
    Ping { partials: Vec<(f32, f32)>, phase: f32, decay: f32, amp: f32, age: u32 },
    /// Filtered noise, decaying.
    Burst { filter: Biquad, amp: f32, decay: f32, delay: u32 },
    /// A rising then falling noise: a car going by.
    Swell { filter: Biquad, amp: f32, len: u32, age: u32 },
    /// A glide in pitch: a bird's chirp.
    Chirp { from: f32, to: f32, len: u32, age: u32, phase: f32, amp: f32, delay: u32 },
}

impl Event {
    /// The next sample, or None when it is over.
    fn next(&mut self, rng: &mut Rng) -> Option<f32> {
        match self {
            Event::Ping { partials, phase, decay, amp, age } => {
                *age += 1;
                *amp *= *decay;
                if *amp < 0.0005 {
                    return None;
                }
                *phase += 1.0 / RATE as f32;
                Some(partials.iter().map(|(f, a)| (TAU * f * *phase).sin() * a).sum::<f32>() * *amp)
            }
            Event::Burst { filter, amp, decay, delay } => {
                if *delay > 0 {
                    *delay -= 1;
                    return Some(0.0);
                }
                *amp *= *decay;
                if *amp < 0.0005 {
                    return None;
                }
                Some(filter.run(rng.signed()) * *amp)
            }
            Event::Swell { filter, amp, len, age } => {
                *age += 1;
                if *age >= *len {
                    return None;
                }
                let at = *age as f32 / *len as f32;
                let shape = (at * PI).sin().powi(3);
                Some(filter.run(rng.signed()) * *amp * shape)
            }
            Event::Chirp { from, to, len, age, phase, amp, delay } => {
                if *delay > 0 {
                    *delay -= 1;
                    return Some(0.0);
                }
                *age += 1;
                if *age >= *len {
                    return None;
                }
                let at = *age as f32 / *len as f32;
                let freq = *from + (*to - *from) * at;
                *phase = (*phase + freq / RATE as f32).fract();
                Some((TAU * *phase).sin() * (at * PI).sin() * *amp)
            }
        }
    }
}

#[derive(Clone, Copy)]
enum Spawn {
    Clink,
    Clack,
    Scrape,
    Car,
    Birdsong,
    Drop,
    Cricket,
}

/// Something that happens every so often, between `every.0` and `every.1` seconds.
struct Spawner {
    what: Spawn,
    every: (f32, f32),
    wait: u32,
}

/// A steady noise: the room, the engine, the wind, the sea.
struct Bed {
    pink: bool,
    filter: Filter,
    freq: f32,
    q: f32,
    gain: f32,
    /// A slow swell (Hz) and how deep.
    swell: f32,
    depth: f32,
    /// How far the swell moves the filter (Hz).
    sweep: f32,
    phase: f32,
    biquad: Biquad,
    colour: Pink,
    deep: Brown,
    count: u32,
}

impl Bed {
    fn new(pink: bool, filter: Filter, freq: f32, q: f32, gain: f32, swell: f32, depth: f32, sweep: f32, phase: f32) -> Self {
        Bed { pink, filter, freq, q, gain, swell, depth, sweep, phase, biquad: Biquad::new(filter, freq, q), colour: Pink::default(), deep: Brown::default(), count: 0 }
    }
    fn next(&mut self, rng: &mut Rng) -> f32 {
        self.phase = (self.phase + self.swell / RATE as f32).fract();
        let wave = 0.5 - 0.5 * (TAU * self.phase).cos();
        self.count += 1;
        if self.sweep > 0.0 && self.count % 64 == 0 {
            self.biquad.set(self.filter, self.freq + self.sweep * wave, self.q);
        }
        let white = rng.signed();
        let noise = if self.pink { self.colour.run(white) } else { self.deep.run(white) };
        self.biquad.run(noise) * self.gain * (1.0 - self.depth + self.depth * wave * wave)
    }
}

/// A small room's echo, so that the crowd sits somewhere.
struct Room {
    combs: Vec<(Vec<f32>, usize)>,
    allpass: (Vec<f32>, usize),
}

impl Room {
    fn new() -> Self {
        let len = |ms: f32| (ms / 1000.0 * RATE as f32) as usize;
        Room { combs: [29.7, 37.1, 41.1, 43.7].iter().map(|&ms| (vec![0.0; len(ms)], 0)).collect(), allpass: (vec![0.0; len(5.0)], 0) }
    }
    fn run(&mut self, x: f32) -> f32 {
        let mut sum = 0.0;
        for (line, at) in &mut self.combs {
            let out = line[*at];
            line[*at] = x + out * 0.72;
            *at = (*at + 1) % line.len();
            sum += out;
        }
        let (line, at) = &mut self.allpass;
        let delayed = line[*at];
        let input = sum * 0.25;
        line[*at] = input + delayed * 0.5;
        *at = (*at + 1) % line.len();
        delayed - input * 0.5
    }
}

/// A place, as an endless sound.
pub struct Ambience {
    rng: Rng,
    talkers: Vec<Talker>,
    beds: Vec<Bed>,
    spawners: Vec<Spawner>,
    events: Vec<Event>,
    /// The crowd is behind a wall of distance.
    distance: Biquad,
    room: Room,
    wet: f32,
    gain: f32,
}

impl Ambience {
    pub fn new(kind: Kind, seed: u64) -> Self {
        let mut rng = Rng(seed | 1);
        let crowd = |n: usize, low: f32, high: f32, rng: &mut Rng| (0..n).map(|_| { let level = rng.range(low, high); Talker::new(rng, level) }).collect::<Vec<_>>();
        let spawn = |what, low, high| Spawner { what, every: (low, high), wait: (low * RATE as f32) as u32 };
        let (talkers, beds, spawners, cutoff, wet) = match kind {
            Kind::Cafe => (
                crowd(7, 0.4, 1.0, &mut rng),
                vec![Bed::new(false, Filter::Low, 160.0, 0.7, 0.05, 0.0, 0.0, 0.0, 0.0)],
                vec![spawn(Spawn::Clink, 2.5, 8.0)],
                2400.0,
                0.32,
            ),
            Kind::Crowd => (crowd(13, 0.35, 0.9, &mut rng), vec![Bed::new(false, Filter::Low, 300.0, 0.7, 0.06, 0.0, 0.0, 0.0, 0.0)], vec![], 2200.0, 0.4),
            Kind::Classroom => (crowd(6, 0.5, 0.9, &mut rng), vec![Bed::new(false, Filter::Low, 200.0, 0.7, 0.03, 0.0, 0.0, 0.0, 0.0)], vec![spawn(Spawn::Scrape, 7.0, 16.0)], 2600.0, 0.38),
            Kind::Train => (
                crowd(3, 0.25, 0.45, &mut rng),
                vec![
                    Bed::new(false, Filter::Low, 110.0, 0.8, 0.2, 0.21, 0.3, 0.0, 0.0),
                    Bed::new(true, Filter::Band, 1300.0, 0.8, 0.05, 0.05, 0.4, 0.0, 0.3),
                ],
                vec![spawn(Spawn::Clack, 1.6, 2.1)],
                1900.0,
                0.22,
            ),
            Kind::Street => (
                crowd(4, 0.25, 0.5, &mut rng),
                vec![Bed::new(false, Filter::Low, 420.0, 0.7, 0.16, 0.04, 0.4, 0.0, 0.0)],
                vec![spawn(Spawn::Car, 3.0, 9.0)],
                2000.0,
                0.15,
            ),
            Kind::Park => (
                crowd(2, 0.15, 0.25, &mut rng),
                vec![Bed::new(true, Filter::Band, 450.0, 0.6, 0.5, 0.07, 0.5, 500.0, 0.0)],
                vec![spawn(Spawn::Birdsong, 1.2, 4.5)],
                1800.0,
                0.1,
            ),
            Kind::Rain => (
                vec![],
                vec![Bed::new(true, Filter::High, 900.0, 0.6, 0.22, 0.03, 0.25, 0.0, 0.0), Bed::new(false, Filter::Low, 220.0, 0.7, 0.08, 0.0, 0.0, 0.0, 0.0)],
                vec![spawn(Spawn::Drop, 0.015, 0.07)],
                6000.0,
                0.1,
            ),
            Kind::Beach => (
                vec![],
                vec![Bed::new(true, Filter::Low, 350.0, 0.6, 0.35, 0.11, 0.85, 1600.0, 0.0), Bed::new(false, Filter::Low, 180.0, 0.7, 0.12, 0.08, 0.7, 0.0, 0.4)],
                vec![],
                6000.0,
                0.05,
            ),
            Kind::Night => (
                vec![],
                vec![Bed::new(true, Filter::Band, 300.0, 0.6, 0.5, 0.05, 0.5, 200.0, 0.0)],
                vec![spawn(Spawn::Cricket, 0.5, 1.3)],
                6000.0,
                0.12,
            ),
        };
        Ambience { rng, talkers, beds, spawners, events: Vec::new(), distance: Biquad::new(Filter::Low, cutoff, 0.7), room: Room::new(), wet, gain: 0.9 }
    }

    fn spawn(&mut self, what: Spawn) {
        let rng = &mut self.rng;
        match what {
            Spawn::Clink => {
                // A spoon on a cup: a few inharmonic partials, high and short.
                let base = rng.range(2200.0, 3600.0);
                let partials = vec![(base, 1.0), (base * 2.76, 0.5), (base * 5.4, 0.25)];
                let amp = rng.range(0.02, 0.06);
                self.events.push(Event::Ping { partials, phase: 0.0, decay: 0.9994, amp, age: 0 });
                if rng.unit() < 0.4 {
                    // Sometimes twice.
                    let partials = vec![(base * 1.05, 1.0), (base * 2.9, 0.5)];
                    self.events.push(Event::Burst { filter: Biquad::new(Filter::Band, base, 20.0), amp: amp * 0.5, decay: 0.9993, delay: (0.12 * RATE as f32) as u32 });
                    self.events.push(Event::Ping { partials, phase: 0.0, decay: 0.9993, amp: amp * 0.7, age: 0 });
                }
            }
            Spawn::Clack => {
                // Ta-dum: both bogies over the same rail joint.
                for (i, delay) in [0.0f32, 0.17].iter().enumerate() {
                    let delay = (delay * RATE as f32) as u32;
                    let amp = if i == 0 { 0.25 } else { 0.2 };
                    self.events.push(Event::Burst { filter: Biquad::new(Filter::Band, 2200.0, 1.5), amp: amp * 0.6, decay: 0.9975, delay });
                    self.events.push(Event::Burst { filter: Biquad::new(Filter::Low, 120.0, 1.0), amp: amp * 1.6, decay: 0.9988, delay });
                }
            }
            Spawn::Scrape => {
                let len = (rng.range(0.25, 0.6) * RATE as f32) as u32;
                self.events.push(Event::Swell { filter: Biquad::new(Filter::Band, rng.range(500.0, 900.0), 3.0), amp: 0.12, len, age: 0 });
            }
            Spawn::Car => {
                let len = (rng.range(2.5, 5.0) * RATE as f32) as u32;
                self.events.push(Event::Swell { filter: Biquad::new(Filter::Low, rng.range(500.0, 900.0), 0.7), amp: rng.range(0.25, 0.5), len, age: 0 });
            }
            Spawn::Birdsong => {
                // A few chirps in a row, each a quick glide.
                let notes = 2 + (rng.next() % 5) as u32;
                let high = rng.range(2800.0, 5200.0);
                let amp = rng.range(0.04, 0.09);
                let mut at = 0u32;
                for _ in 0..notes {
                    let len = (rng.range(0.05, 0.12) * RATE as f32) as u32;
                    let (from, to) = if rng.unit() < 0.5 { (high, high * rng.range(0.7, 0.9)) } else { (high * 0.85, high * 1.1) };
                    self.events.push(Event::Chirp { from, to, len, age: 0, phase: 0.0, amp, delay: at });
                    at += len + (rng.range(0.03, 0.09) * RATE as f32) as u32;
                }
            }
            Spawn::Drop => {
                let f = rng.range(1800.0, 5500.0);
                self.events.push(Event::Ping { partials: vec![(f, 1.0)], phase: 0.0, decay: 0.996, amp: rng.range(0.004, 0.02), age: 0 });
            }
            Spawn::Cricket => {
                let f = rng.range(4300.0, 4900.0);
                let pulses = 3 + (rng.next() % 3) as u32;
                for p in 0..pulses {
                    let len = (0.014 * RATE as f32) as u32;
                    self.events.push(Event::Chirp { from: f, to: f, len, age: 0, phase: 0.0, amp: 0.09, delay: p * (0.028 * RATE as f32) as u32 });
                }
            }
        }
    }

    fn sample(&mut self) -> f32 {
        let mut due = Vec::new();
        for (i, spawner) in self.spawners.iter_mut().enumerate() {
            if spawner.wait == 0 {
                due.push(i);
            } else {
                spawner.wait -= 1;
            }
        }
        for i in due {
            let (low, high) = self.spawners[i].every;
            self.spawners[i].wait = (self.rng.range(low, high) * RATE as f32) as u32;
            let what = self.spawners[i].what;
            self.spawn(what);
        }
        let rng = &mut self.rng;
        let mut voices = 0.0;
        for talker in &mut self.talkers {
            voices += talker.next(rng);
        }
        let voices = self.distance.run(voices * 0.35);
        let mut rest = 0.0;
        for bed in &mut self.beds {
            rest += bed.next(rng);
        }
        let mut i = 0;
        while i < self.events.len() {
            match self.events[i].next(rng) {
                Some(x) => {
                    rest += x;
                    i += 1;
                }
                None => {
                    self.events.swap_remove(i);
                }
            }
        }
        let dry = voices + rest;
        let out = dry + self.room.run(dry) * self.wet;
        (out * self.gain).tanh() * 0.5
    }
}

impl Iterator for Ambience {
    type Item = rodio::Sample;
    fn next(&mut self) -> Option<f32> {
        Some(self.sample())
    }
}

impl Source for Ambience {
    fn current_span_len(&self) -> Option<usize> {
        None
    }
    fn channels(&self) -> rodio::ChannelCount {
        1.try_into().unwrap()
    }
    fn sample_rate(&self) -> rodio::SampleRate {
        RATE.try_into().unwrap()
    }
    fn total_duration(&self) -> Option<Duration> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ALL: [&str; 9] = ["cafe", "crowd", "classroom", "train", "street", "park", "rain", "beach", "night"];

    fn render(kind: Kind, seconds: f32) -> Vec<f32> {
        Ambience::new(kind, 7).take((seconds * RATE as f32) as usize).collect()
    }

    fn rms(samples: &[f32]) -> f32 {
        (samples.iter().map(|s| s * s).sum::<f32>() / samples.len() as f32).sqrt()
    }

    #[test]
    fn every_place_sounds_and_stays_in_range() {
        for name in ALL {
            let kind = Kind::parse(name).unwrap();
            let sound = render(kind, 6.0);
            let level = rms(&sound[RATE as usize..]);
            println!("{name}: rms {level:.4}");
            assert!(sound.iter().all(|s| s.is_finite() && s.abs() <= 0.5), "{name} clips or breaks");
            // Heard, but soft: behind a voice; and about as loud as each other.
            assert!(level > 0.015 && level < 0.07, "{name}: rms {level}");
        }
        assert!(Kind::parse("mars").is_none());
    }

    #[test]
    fn a_crowd_comes_and_goes_like_talk() {
        // Its loudness moves: phrases and pauses, not a steady hiss.
        let sound = render(Kind::Cafe, 8.0);
        let windows: Vec<f32> = sound.chunks(RATE as usize / 10).map(rms).collect();
        let mean = windows.iter().sum::<f32>() / windows.len() as f32;
        let spread = (windows.iter().map(|w| (w - mean).powi(2)).sum::<f32>() / windows.len() as f32).sqrt();
        assert!(spread / mean > 0.08, "too steady: {}", spread / mean);
    }

    #[test]
    fn is_fast_enough_to_play_in_real_time() {
        let start = std::time::Instant::now();
        let _ = render(Kind::Crowd, 10.0);
        // Debug builds are slow; ten seconds of the busiest place must still take under five.
        assert!(start.elapsed() < Duration::from_secs(5), "{:?}", start.elapsed());
    }

    /// Writes each place to /tmp to listen to:  cargo test write_places -- --ignored
    #[test]
    #[ignore = "writes files"]
    fn write_places() {
        for name in ALL {
            let sound = render(Kind::parse(name).unwrap(), 12.0);
            let mut wav = Vec::new();
            let data = sound.iter().flat_map(|s| ((s * 32767.0) as i16).to_le_bytes()).collect::<Vec<u8>>();
            wav.extend_from_slice(b"RIFF");
            wav.extend_from_slice(&(36 + data.len() as u32).to_le_bytes());
            wav.extend_from_slice(b"WAVEfmt ");
            wav.extend_from_slice(&[16, 0, 0, 0, 1, 0, 1, 0]);
            wav.extend_from_slice(&RATE.to_le_bytes());
            wav.extend_from_slice(&(RATE * 2).to_le_bytes());
            wav.extend_from_slice(&[2, 0, 16, 0]);
            wav.extend_from_slice(b"data");
            wav.extend_from_slice(&(data.len() as u32).to_le_bytes());
            wav.extend_from_slice(&data);
            std::fs::write(std::env::temp_dir().join(format!("ambience-{name}.wav")), wav).unwrap();
        }
    }
}
