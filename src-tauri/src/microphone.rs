//! Listens to the player, in one of two ways:
//!
//! - **Hold to talk**: everything from `start` to `finish` is one utterance.
//! - **Conversation**: listens until stopped, and hands on each utterance when
//!   the player pauses. What the app says itself is ignored, because the
//!   microphone hears the speakers too. With headphones it isn't: the player
//!   can talk over the companion, which stops her.
//!
//! Not in the webview: WebKitGTK refuses the microphone unless asked in ways
//! Tauri doesn't offer, and this way it works the same on every system.

use rodio::microphone::MicrophoneBuilder;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};

/// What speech recognition expects.
pub const RATE: u32 = 16_000;
const FRAME_MS: u32 = 30;
const FRAME: usize = (RATE * FRAME_MS / 1000) as usize;

#[derive(Clone, Copy, PartialEq, Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    Hold,
    Conversation,
}

#[derive(Debug, PartialEq)]
pub enum Event {
    /// How loud it is, 0 to 1, about ten times a second.
    Level(f32),
    /// The player began to speak (conversation only).
    Speaking,
    /// The player paused between phrases, too briefly to have finished, after
    /// this much speech: a moment for a listener's "mhm" (conversation only).
    Pause(u32),
    /// The player speaks while the companion does (headphones only): she should stop.
    Interrupt,
    /// What was said, at `RATE`, mono.
    Utterance(Vec<f32>),
    /// Nothing was said (hold to talk), or a sound was too short to be speech.
    Nothing,
    /// Listening ended, with the reason if it wasn't asked for.
    Ended(Option<String>),
}

// ---------------------------------------------------------------------------
// Cutting a stream into utterances
// ---------------------------------------------------------------------------

/// Kept from before the start, so that the first sound isn't cut off.
const PRE_ROLL_MS: u32 = 300;
/// Loud frames in a row that count as the start of speech, not a click.
const START_FRAMES: u32 = 3;
/// A pause this long ends an utterance.
const END_PAUSE_MS: u32 = 800;
/// A pause this long, in the middle of an utterance, is between two phrases. A
/// multiple of FRAME_MS, and well under END_PAUSE_MS, so that a "mhm" in it
/// comes before the player goes on or has finished.
const PHRASE_PAUSE_MS: u32 = 360;
/// Less speech than this was a noise.
const MIN_SPEECH_MS: u32 = 250;
const MAX_UTTERANCE_MS: u32 = 30_000;
/// Silence kept at the end.
const TAIL_MS: u32 = 300;
/// Quieter than this (RMS of full scale) is never speech: about -42 dBFS.
const MIN_LEVEL: f32 = 0.008;
/// Speech is this much louder than the background: about +10 dB.
const ABOVE_NOISE: f32 = 3.2;
/// Spent measuring the background before anything counts as speech.
const CALIBRATION_FRAMES: u32 = 10;

/// Speech over the companion this long stops her; less may be a cough or a click.
const INTERRUPT_MS: u32 = 300;

/// Says when the player talks over the companion: once per utterance.
#[derive(Default)]
pub struct Interrupter {
    fired: bool,
}

impl Interrupter {
    /// `voiced_ms`: of the utterance going on, if any. `playing`: the companion speaks.
    pub fn update(&mut self, voiced_ms: Option<u32>, playing: bool) -> bool {
        let Some(voiced_ms) = voiced_ms else {
            self.fired = false;
            return false;
        };
        let fire = playing && !self.fired && voiced_ms >= INTERRUPT_MS;
        self.fired |= fire;
        fire
    }
}

#[derive(Debug, PartialEq)]
pub enum Cut {
    Started,
    /// A pause between phrases, after this much speech (PHRASE_PAUSE_MS).
    Paused(u32),
    Utterance(Vec<f32>),
    /// Started, but turned out to be a noise.
    Dropped,
}

pub struct Segmenter {
    /// The level of the background, learnt while nobody speaks.
    noise: f32,
    frames_heard: u32,
    before: VecDeque<f32>,
    loud_in_a_row: u32,
    speech: Option<Vec<f32>>,
    voiced_ms: u32,
    quiet_ms: u32,
}

pub fn rms(frame: &[f32]) -> f32 {
    if frame.is_empty() {
        return 0.0;
    }
    (frame.iter().map(|s| s * s).sum::<f32>() / frame.len() as f32).sqrt()
}

fn ms_to_samples(ms: u32) -> usize {
    (RATE * ms / 1000) as usize
}

impl Default for Segmenter {
    fn default() -> Self {
        Segmenter { noise: 0.0, frames_heard: 0, before: VecDeque::new(), loud_in_a_row: 0, speech: None, voiced_ms: 0, quiet_ms: 0 }
    }
}

impl Segmenter {
    /// Forgets what was heard, but not the background.
    pub fn reset(&mut self) {
        self.before.clear();
        self.loud_in_a_row = 0;
        self.speech = None;
    }

    /// How much of the utterance going on was speech, if one is.
    pub fn voiced_ms(&self) -> Option<u32> {
        self.speech.as_ref().map(|_| self.voiced_ms)
    }

    pub fn is_loud(&self, level: f32) -> bool {
        level >= MIN_LEVEL && level >= self.noise * ABOVE_NOISE
    }

    /// One frame of `FRAME` samples.
    pub fn push(&mut self, frame: &[f32]) -> Option<Cut> {
        let level = rms(frame);
        let calibrating = self.frames_heard < CALIBRATION_FRAMES;
        self.frames_heard = self.frames_heard.saturating_add(1);
        let loud = !calibrating && self.is_loud(level);
        let Some(speech) = &mut self.speech else {
            // Falls fast and rises slowly, so that speech doesn't become the background.
            let rate = if calibrating || level < self.noise { 0.2 } else { 0.01 };
            self.noise += (level - self.noise) * rate;
            self.before.extend(frame);
            let keep = ms_to_samples(PRE_ROLL_MS) + frame.len() * START_FRAMES as usize;
            while self.before.len() > keep {
                self.before.pop_front();
            }
            self.loud_in_a_row = if loud { self.loud_in_a_row + 1 } else { 0 };
            if self.loud_in_a_row < START_FRAMES {
                return None;
            }
            self.speech = Some(self.before.drain(..).collect());
            self.voiced_ms = START_FRAMES * FRAME_MS;
            self.quiet_ms = 0;
            return Some(Cut::Started);
        };
        speech.extend_from_slice(frame);
        if loud {
            self.voiced_ms += FRAME_MS;
            self.quiet_ms = 0;
        } else {
            self.quiet_ms += FRAME_MS;
        }
        let too_long = speech.len() >= ms_to_samples(MAX_UTTERANCE_MS);
        // Once per pause, as it reaches the length; a noise isn't speech to react to.
        if self.quiet_ms == PHRASE_PAUSE_MS && self.voiced_ms >= MIN_SPEECH_MS && !too_long {
            return Some(Cut::Paused(self.voiced_ms));
        }
        if self.quiet_ms < END_PAUSE_MS && !too_long {
            return None;
        }
        let mut speech = self.speech.take().unwrap_or_default();
        self.loud_in_a_row = 0;
        if self.voiced_ms < MIN_SPEECH_MS {
            return Some(Cut::Dropped);
        }
        let silence = ms_to_samples(self.quiet_ms.saturating_sub(TAIL_MS));
        speech.truncate(speech.len().saturating_sub(silence));
        Some(Cut::Utterance(speech))
    }
}

// ---------------------------------------------------------------------------
// From the device to 16 kHz mono
// ---------------------------------------------------------------------------

/// Averages over each output sample, which also keeps out what is too high to keep.
pub struct Resampler {
    /// Input samples per output sample.
    ratio: f64,
    owed: f64,
    sum: f32,
    count: u32,
}

impl Resampler {
    pub fn new(from: u32, to: u32) -> Self {
        Resampler { ratio: from as f64 / to as f64, owed: 0.0, sum: 0.0, count: 0 }
    }

    pub fn push(&mut self, sample: f32, mut out: impl FnMut(f32)) {
        self.sum += sample;
        self.count += 1;
        self.owed += 1.0;
        if self.owed < self.ratio {
            return;
        }
        let value = self.sum / self.count as f32;
        (self.sum, self.count) = (0.0, 0);
        while self.owed >= self.ratio {
            out(value);
            self.owed -= self.ratio;
        }
    }
}

/// 16-bit PCM, as speech recognition servers take it.
pub fn wav(samples: &[f32]) -> Vec<u8> {
    let data_len = (samples.len() * 2) as u32;
    let mut out = Vec::with_capacity(44 + data_len as usize);
    out.extend(b"RIFF");
    out.extend((36 + data_len).to_le_bytes());
    out.extend(b"WAVEfmt ");
    out.extend(16u32.to_le_bytes());
    out.extend(1u16.to_le_bytes()); // PCM
    out.extend(1u16.to_le_bytes()); // mono
    out.extend(RATE.to_le_bytes());
    out.extend((RATE * 2).to_le_bytes());
    out.extend(2u16.to_le_bytes());
    out.extend(16u16.to_le_bytes());
    out.extend(b"data");
    out.extend(data_len.to_le_bytes());
    for sample in samples {
        out.extend(((sample.clamp(-1.0, 1.0) * i16::MAX as f32) as i16).to_le_bytes());
    }
    out
}

// ---------------------------------------------------------------------------
// The one microphone
// ---------------------------------------------------------------------------

struct Session {
    stop: Arc<AtomicBool>,
    finish: Arc<AtomicBool>,
}

static SESSION: Mutex<Option<Session>> = Mutex::new(None);

fn session() -> std::sync::MutexGuard<'static, Option<Session>> {
    SESSION.lock().unwrap_or_else(|e| e.into_inner())
}

/// Starts listening, instead of what listened before. Returns once the
/// microphone is open, or why it couldn't be. `headphones`: the microphone
/// doesn't hear the companion, so it listens while she speaks.
pub fn start(mode: Mode, headphones: bool, on_event: impl Fn(Event) + Send + 'static) -> Result<(), String> {
    cancel();
    let stop = Arc::new(AtomicBool::new(false));
    let finish = Arc::new(AtomicBool::new(false));
    let (opened, result) = mpsc::channel();
    let (thread_stop, thread_finish) = (stop.clone(), finish.clone());
    std::thread::Builder::new()
        .name("microphone".into())
        .spawn(move || listen(mode, headphones, &thread_stop, &thread_finish, opened, &on_event))
        .map_err(|e| e.to_string())?;
    result.recv().map_err(|_| "The microphone stopped while opening.".to_string())??;
    *session() = Some(Session { stop, finish });
    Ok(())
}

/// Hold to talk: hands on what was said. Conversation: stops.
pub fn finish() {
    if let Some(session) = session().take() {
        session.finish.store(true, Ordering::SeqCst);
    }
}

/// Stops, and forgets what was said.
pub fn cancel() {
    if let Some(session) = session().take() {
        session.stop.store(true, Ordering::SeqCst);
    }
}

fn listen(mode: Mode, headphones: bool, stop: &AtomicBool, finish: &AtomicBool, opened: mpsc::Sender<Result<(), String>>, on_event: &dyn Fn(Event)) {
    let microphone = MicrophoneBuilder::new()
        .default_device()
        .and_then(|builder| builder.default_config())
        .map_err(|e| format!("There is no microphone: {e}"))
        .and_then(|builder| builder.open_stream().map_err(|e| format!("Couldn't open the microphone: {e}")));
    let microphone = match microphone {
        Ok(microphone) => microphone,
        Err(e) => {
            let _ = opened.send(Err(e));
            return;
        }
    };
    let _ = opened.send(Ok(()));
    let channels = microphone.config().channel_count.get() as usize;
    let mut resampler = Resampler::new(microphone.config().sample_rate.get(), RATE);
    let mut segmenter = Segmenter::default();
    let mut interrupter = Interrupter::default();
    let mut held: Vec<f32> = Vec::new();
    let mut spoke = false;
    let mut frame: Vec<f32> = Vec::with_capacity(FRAME);
    let mut frames = 0u32;
    let mut sum = 0.0;
    let mut in_frame = 0;

    for sample in microphone {
        if stop.load(Ordering::Relaxed) {
            on_event(Event::Ended(None));
            return;
        }
        if finish.load(Ordering::Relaxed) {
            break;
        }
        // Mono: the average of the channels.
        sum += sample;
        in_frame += 1;
        if in_frame < channels {
            continue;
        }
        let mono = sum / channels as f32;
        (sum, in_frame) = (0.0, 0);
        resampler.push(mono, |s| frame.push(s));
        if frame.len() < FRAME {
            continue;
        }
        frames += 1;
        if frames % 3 == 0 {
            // -60 dBFS to 0 as 0 to 1.
            on_event(Event::Level(((20.0 * rms(&frame).max(1e-6).log10() + 60.0) / 60.0).clamp(0.0, 1.0)));
        }
        match mode {
            Mode::Hold => {
                spoke |= segmenter.is_loud(rms(&frame));
                held.extend_from_slice(&frame);
                if held.len() >= ms_to_samples(MAX_UTTERANCE_MS) {
                    break;
                }
            }
            // The app's own voice, or its echo.
            Mode::Conversation if !headphones && crate::audio::voice_heard_within(400) => segmenter.reset(),
            Mode::Conversation => {
                match segmenter.push(&frame) {
                    Some(Cut::Started) => on_event(Event::Speaking),
                    Some(Cut::Paused(voiced_ms)) => on_event(Event::Pause(voiced_ms)),
                    Some(Cut::Utterance(speech)) => on_event(Event::Utterance(speech)),
                    Some(Cut::Dropped) => on_event(Event::Nothing),
                    None => {}
                }
                // Her "mhm" while they talk is her listening, not talking: it never counts as talked over.
                let talking = crate::audio::voice_heard_within(0) && !crate::audio::murmuring();
                if interrupter.update(segmenter.voiced_ms(), talking) {
                    on_event(Event::Interrupt);
                }
            }
        }
        frame.clear();
    }
    if mode == Mode::Hold && !stop.load(Ordering::Relaxed) {
        on_event(if spoke { Event::Utterance(held) } else { Event::Nothing });
    }
    let ended_by_device = !stop.load(Ordering::Relaxed) && !finish.load(Ordering::Relaxed) && mode == Mode::Conversation;
    on_event(Event::Ended(ended_by_device.then(|| "The microphone stopped.".to_string())));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(ms: u32, amplitude: f32) -> Vec<f32> {
        (0..ms_to_samples(ms)).map(|i| amplitude * (i as f32 * 0.07).sin()).collect()
    }

    fn noise(ms: u32, amplitude: f32) -> Vec<f32> {
        // Deterministic, and loud enough to be a background.
        (0..ms_to_samples(ms)).map(|i| amplitude * (((i * 7919) % 200) as f32 / 100.0 - 1.0)).collect()
    }

    fn run(segmenter: &mut Segmenter, audio: &[f32]) -> Vec<Cut> {
        audio.chunks(FRAME).filter(|f| f.len() == FRAME).filter_map(|f| segmenter.push(f)).collect()
    }

    #[test]
    fn cuts_speech_at_pauses_and_keeps_its_start() {
        let mut segmenter = Segmenter::default();
        let audio = [noise(1000, 0.002), tone(1200, 0.2), noise(1000, 0.002), tone(600, 0.2), noise(1000, 0.002)].concat();
        let cuts = run(&mut segmenter, &audio);
        let lengths: Vec<_> = cuts
            .iter()
            .filter_map(|c| match c {
                Cut::Utterance(s) => Some(s.len() * 1000 / RATE as usize),
                _ => None,
            })
            .collect();
        assert_eq!(cuts.iter().filter(|c| **c == Cut::Started).count(), 2);
        assert_eq!(lengths.len(), 2, "{cuts:?}");
        // The speech, the pre-roll before it, and a short tail.
        assert!((1400..=1900).contains(&lengths[0]), "{lengths:?}");
        assert!((800..=1300).contains(&lengths[1]), "{lengths:?}");
    }

    #[test]
    fn tells_of_a_pause_between_phrases_once_and_still_ends_the_utterance() {
        let mut segmenter = Segmenter::default();
        // Speech, a pause between phrases, more speech, then the end.
        let audio = [noise(1000, 0.002), tone(1500, 0.2), noise(450, 0.002), tone(900, 0.2), noise(1000, 0.002)].concat();
        let cuts = run(&mut segmenter, &audio);
        let pauses: Vec<u32> = cuts.iter().filter_map(|c| if let Cut::Paused(ms) = c { Some(*ms) } else { None }).collect();
        // One after each phrase: the second comes before the end.
        assert_eq!(pauses.len(), 2, "{cuts:?}");
        assert!((1400..=1600).contains(&pauses[0]), "{pauses:?}");
        assert!(pauses[1] > pauses[0]);
        assert_eq!(cuts.iter().filter(|c| matches!(c, Cut::Utterance(_))).count(), 1, "a short pause doesn't end it");
        assert!(matches!(cuts.last(), Some(Cut::Utterance(_))));
    }

    #[test]
    fn no_pause_for_a_noise() {
        let mut segmenter = Segmenter::default();
        let cuts = run(&mut segmenter, &[noise(1000, 0.002), tone(150, 0.2), noise(1000, 0.002)].concat());
        assert!(!cuts.iter().any(|c| matches!(c, Cut::Paused(_))), "{cuts:?}");
    }

    #[test]
    fn ignores_clicks_and_a_steady_background() {
        let mut segmenter = Segmenter::default();
        let audio = [noise(1000, 0.03), tone(90, 0.3), noise(1500, 0.03)].concat();
        let cuts = run(&mut segmenter, &audio);
        assert_eq!(cuts, [Cut::Started, Cut::Dropped], "a click");
        // Speech over that background still counts.
        let cuts = run(&mut segmenter, &[tone(800, 0.3), noise(1000, 0.03)].concat());
        assert!(cuts.iter().any(|c| matches!(c, Cut::Utterance(_))), "{cuts:?}");
    }

    #[test]
    fn ends_overlong_speech() {
        let mut segmenter = Segmenter::default();
        let cuts = run(&mut segmenter, &[noise(500, 0.002), tone(MAX_UTTERANCE_MS + 1000, 0.2)].concat());
        assert!(matches!(cuts.get(1), Some(Cut::Utterance(s)) if s.len() >= ms_to_samples(MAX_UTTERANCE_MS)), "{:?}", cuts.len());
    }

    #[test]
    fn interrupts_once_when_the_player_talks_over_her() {
        let mut interrupter = Interrupter::default();
            assert!(!interrupter.update(Some(240), true), "too short yet: a cough");
        assert!(interrupter.update(Some(330), true));
        assert!(!interrupter.update(Some(600), true), "once per utterance");
        assert!(!interrupter.update(None, true));
        assert!(!interrupter.update(Some(400), false), "she is silent");
        assert!(interrupter.update(Some(420), true), "a new utterance can again");
    }

    #[test]
    fn tells_how_much_was_speech() {
        let mut segmenter = Segmenter::default();
        assert_eq!(segmenter.voiced_ms(), None);
        run(&mut segmenter, &[noise(500, 0.002), tone(600, 0.2)].concat());
        assert!(segmenter.voiced_ms().is_some_and(|ms| (500..=600).contains(&ms)), "{:?}", segmenter.voiced_ms());
    }

    #[test]
    fn resamples_to_the_right_rate() {
        for from in [8_000, 16_000, 44_100, 48_000] {
            let mut resampler = Resampler::new(from, RATE);
            let mut count = 0;
            for _ in 0..from {
                resampler.push(0.5, |s| {
                    assert_eq!(s, 0.5);
                    count += 1;
                });
            }
            assert!((RATE as i64 - count).abs() <= 1, "{from}: {count}");
        }
    }

    #[test]
    fn writes_a_wav_file() {
        let file = wav(&[0.0, 1.0, -1.0]);
        assert_eq!(&file[..4], b"RIFF");
        assert_eq!(file.len(), 44 + 6);
        assert_eq!(&file[44..], &[0, 0, 0xff, 0x7f, 0x01, 0x80]);
    }
}
