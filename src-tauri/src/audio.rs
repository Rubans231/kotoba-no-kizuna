//! Plays sound. Not in the webview, because on Linux that stays silent without
//! extra GStreamer packages.

use rodio::source::{SineWave, Source};
use rodio::{Decoder, DeviceSinkBuilder, MixerDeviceSink, Player};
use std::io::Cursor;
use std::sync::atomic::{AtomicU32, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// The voice that is heard now. There is only one at a time.
static SPEAKING: Mutex<Option<Arc<Player>>> = Mutex::new(None);
static STOPS: AtomicU64 = AtomicU64::new(0);
/// How many voices are coming out of the speakers now.
static PLAYING: AtomicUsize = AtomicUsize::new(0);
/// When the last one ended, in ms since the UNIX epoch.
static ENDED_AT: AtomicU64 = AtomicU64::new(0);

/// Whether a voice was heard in the last `ms`: the microphone would pick it up.
pub fn voice_heard_within(ms: u64) -> bool {
    PLAYING.load(Ordering::SeqCst) > 0 || now_ms().saturating_sub(ENDED_AT.load(Ordering::SeqCst)) < ms
}

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// How many of the voices playing are a listener's "mhm" (`Murmur`).
static MURMURS: AtomicUsize = AtomicUsize::new(0);

/// Whether a voice playing now is her "mhm" while the player talks. It still
/// counts as a voice the microphone hears (voice_heard_within), but talking
/// over it is what it is for, so it doesn't stop her (microphone.rs).
pub fn murmuring() -> bool {
    MURMURS.load(Ordering::SeqCst) > 0
}

/// Held while a "mhm" plays.
pub struct Murmur;

impl Murmur {
    pub fn start() -> Self {
        MURMURS.fetch_add(1, Ordering::SeqCst);
        Murmur
    }
}

impl Drop for Murmur {
    fn drop(&mut self) {
        MURMURS.fetch_sub(1, Ordering::SeqCst);
    }
}

struct Playing;

impl Playing {
    fn start() -> Self {
        PLAYING.fetch_add(1, Ordering::SeqCst);
        Playing
    }
}

impl Drop for Playing {
    fn drop(&mut self) {
        ENDED_AT.store(now_ms(), Ordering::SeqCst);
        PLAYING.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Passes a sound through, and keeps how loud it is now: the RMS of the last
/// 25 ms, which the lips follow.
struct Metered<S> {
    inner: S,
    level: Arc<AtomicU32>,
    window: u32,
    sum: f32,
    count: u32,
}

impl<S: Source> Metered<S> {
    fn new(inner: S, level: Arc<AtomicU32>) -> Self {
        let window = (inner.sample_rate().get() * inner.channels().get() as u32 / 40).max(1);
        Metered { inner, level, window, sum: 0.0, count: 0 }
    }
}

impl<S: Source> Iterator for Metered<S> {
    type Item = rodio::Sample;

    fn next(&mut self) -> Option<Self::Item> {
        let sample = self.inner.next()?;
        self.sum += sample * sample;
        self.count += 1;
        if self.count == self.window {
            self.level.store((self.sum / self.count as f32).sqrt().to_bits(), Ordering::Relaxed);
            (self.sum, self.count) = (0.0, 0);
        }
        Some(sample)
    }
}

impl<S: Source> Source for Metered<S> {
    fn current_span_len(&self) -> Option<usize> {
        self.inner.current_span_len()
    }
    fn channels(&self) -> rodio::ChannelCount {
        self.inner.channels()
    }
    fn sample_rate(&self) -> rodio::SampleRate {
        self.inner.sample_rate()
    }
    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }
}

/// How often the level is passed on while a voice plays.
const LEVEL_EVERY: Duration = Duration::from_millis(25);

/// Opened for each sound, so that it goes to the device that is in use by then.
pub(crate) fn open_device() -> Result<MixerDeviceSink, String> {
    let mut device = DeviceSinkBuilder::open_default_sink().map_err(|e| format!("Couldn't open the sound device: {e}"))?;
    device.log_on_drop(false);
    Ok(device)
}

/// Passed to `play_voice`, so that a stop in between isn't missed.
pub fn stop_count() -> u64 {
    STOPS.load(Ordering::SeqCst)
}

/// Plays a WAV file until it ends or is stopped. Blocks. Calls `on_level`
/// with how loud it is (RMS, 0 to 1) about 40 times a second, and with 0 at the end.
pub fn play_voice(wav: Vec<u8>, volume: f32, stops_before: u64, on_level: &dyn Fn(f32)) -> Result<(), String> {
    let sound = Decoder::new_wav(Cursor::new(wav)).map_err(|e| format!("The voice server sent sound that can't be read: {e}"))?;
    let device = open_device()?;
    let player = Arc::new(Player::connect_new(device.mixer()));
    player.set_volume(volume.clamp(0.0, 1.0));
    {
        let mut speaking = SPEAKING.lock().unwrap_or_else(|e| e.into_inner());
        if stop_count() != stops_before {
            return Ok(());
        }
        if let Some(before) = speaking.replace(player.clone()) {
            before.stop();
        }
    }
    let _playing = Playing::start();
    let level = Arc::new(AtomicU32::new(0));
    player.append(Metered::new(sound, level.clone()));
    while !player.empty() {
        on_level(f32::from_bits(level.load(Ordering::Relaxed)));
        std::thread::sleep(LEVEL_EVERY);
    }
    // The player is empty once its last sample is handed to the device, but the
    // device still has a moment of sound to play. Closing it now cut the ends of sentences.
    let stops_now = stop_count();
    let mut left = DEVICE_TAIL;
    while left > Duration::ZERO && stop_count() == stops_now {
        std::thread::sleep(LEVEL_EVERY);
        left = left.saturating_sub(LEVEL_EVERY);
    }
    on_level(0.0);
    Ok(())
}

/// The longest pause kept inside a spoken part: the voice model stops for
/// half a second or more at commas and full stops, longer than people do.
const MAX_PAUSE_MS: u32 = 260;
/// Loudness (RMS of full scale) under which a 10 ms window counts as pause.
const PAUSE_LEVEL: f32 = 0.012;

/// Shortens every pause inside speech that is longer than `max_ms` to `max_ms`,
/// keeping its start and end (the breath out and in) and crossfading where the
/// middle is cut, so it never clicks. Found in 10 ms windows of loudness, so
/// quiet sounds in words (an "s", an "f") aren't taken for pauses.
pub fn compress_pauses(samples: &[f32], channels: usize, rate: u32, level: f32, max_ms: u32) -> Vec<f32> {
    let channels = channels.max(1);
    let window = (rate as usize / 100).max(1);
    let frames = samples.len() / channels;
    let windows = frames / window;
    let quiet: Vec<bool> = (0..windows)
        .map(|w| {
            let range = w * window * channels..(w + 1) * window * channels;
            let energy: f32 = samples[range.clone()].iter().map(|s| s * s).sum::<f32>() / range.len() as f32;
            energy.sqrt() < level
        })
        .collect();
    let keep = (max_ms as usize * rate as usize / 1000 / window).max(2);
    let fade = window;
    let mut out: Vec<f32> = Vec::with_capacity(samples.len());
    let mut from = 0usize; // frame up to which samples are copied
    let mut w = 0;
    while w < windows {
        if !quiet[w] {
            w += 1;
            continue;
        }
        let start = w;
        while w < windows && quiet[w] {
            w += 1;
        }
        let length = w - start;
        // Only pauses between sounds: not the ends of the part, which are trimmed elsewhere.
        if length <= keep || start == 0 || w >= windows {
            continue;
        }
        // Keep the first and last halves of `keep`; cut the middle.
        let cut_from = (start + keep / 2) * window;
        let cut_to = (w - keep / 2) * window;
        out.extend_from_slice(&samples[from * channels..cut_from * channels]);
        // Crossfade the end of the kept start into the start of the kept end.
        let n = fade.min(out.len() / channels).min(frames - cut_to);
        let base = out.len() - n * channels;
        for i in 0..n {
            let t = (i + 1) as f32 / (n + 1) as f32;
            for c in 0..channels {
                let a = out[base + i * channels + c];
                let b = samples[(cut_to + i) * channels + c];
                out[base + i * channels + c] = a * (1.0 - t) + b * t;
            }
        }
        from = cut_to + n;
    }
    out.extend_from_slice(&samples[from * channels..]);
    out
}

/// Speech played faster or slower without changing its pitch (WSOLA: the sound
/// cut into overlapping windows, each laid where it joins the last most
/// smoothly, spaced further apart or closer together). `samples` are
/// interleaved; each channel is stretched alike. `speed` 1 returns them as they are.
pub fn time_stretch(samples: &[f32], channels: usize, rate: u32, speed: f32) -> Vec<f32> {
    let channels = channels.max(1);
    if (speed - 1.0).abs() < 0.01 || samples.len() < channels * 64 {
        return samples.to_vec();
    }
    let frames = samples.len() / channels;
    // Mono to find where the windows join best; every channel follows the same cuts.
    let mono: Vec<f32> = (0..frames).map(|f| samples[f * channels..(f + 1) * channels].iter().sum::<f32>() / channels as f32).collect();
    let window = (rate as usize * 30 / 1000).max(32);
    let hop_out = window / 2;
    let hop_in = (hop_out as f32 * speed).max(1.0);
    let search = (rate as usize * 8 / 1000).max(4);
    let fade: Vec<f32> = (0..window).map(|i| 0.5 - 0.5 * (std::f32::consts::TAU * i as f32 / window as f32).cos()).collect();
    let out_frames = (frames as f32 / speed) as usize + window;
    let mut out = vec![0.0f32; out_frames * channels];
    let mut weight = vec![0.0f32; out_frames];
    let mut previous: Option<usize> = None;
    let mut k = 0usize;
    loop {
        let nominal = (k as f32 * hop_in) as usize;
        let at_out = k * hop_out;
        if nominal + window >= frames || at_out + window >= out_frames {
            break;
        }
        // Where the window continues the last one most smoothly, near where it should start.
        let start = match previous {
            None => nominal,
            Some(prev) => {
                let natural = prev + hop_out;
                let lo = nominal.saturating_sub(search);
                let hi = (nominal + search).min(frames - window - 1);
                let overlap = window - hop_out;
                (lo..=hi)
                    .max_by(|&a, &b| {
                        let score = |c: usize| -> f32 { (0..overlap).step_by(2).map(|i| mono.get(natural + i).copied().unwrap_or(0.0) * mono[c + i]).sum() };
                        score(a).partial_cmp(&score(b)).unwrap_or(std::cmp::Ordering::Equal)
                    })
                    .unwrap_or(nominal)
            }
        };
        for i in 0..window {
            let w = fade[i];
            for c in 0..channels {
                out[(at_out + i) * channels + c] += samples[(start + i) * channels + c] * w;
            }
            weight[at_out + i] += w;
        }
        previous = Some(start);
        k += 1;
    }
    let used = (k * hop_out + window / 2).min(out_frames);
    for f in 0..used {
        if weight[f] > 1e-3 {
            for c in 0..channels {
                out[f * channels + c] /= weight[f];
            }
        }
    }
    out.truncate(used * channels);
    out
}

/// Quieter than this (of full scale) is silence, at the ends of a spoken part.
const SILENCE: f32 = 0.012;
/// Kept of a part's silence at each end, so a word's breath isn't clipped.
const KEEP_MS: u32 = 40;
/// Between two parts of one text: a breath, not a stop.
const BETWEEN_MS: u32 = 90;

/// The samples of an interleaved buffer to keep: from the first sound to the
/// last, with `keep_ms` either side, on frame boundaries. Empty if all silence.
pub fn trim_silence(samples: &[f32], channels: usize, rate: u32, threshold: f32, keep_ms: u32) -> std::ops::Range<usize> {
    let channels = channels.max(1);
    let frames = samples.len() / channels;
    let loud = |frame: usize| samples[frame * channels..(frame + 1) * channels].iter().any(|s| s.abs() > threshold);
    let Some(first) = (0..frames).find(|&f| loud(f)) else { return 0..0 };
    let last = (0..frames).rev().find(|&f| loud(f)).unwrap_or(first);
    let keep = (rate as usize * keep_ms as usize) / 1000;
    first.saturating_sub(keep) * channels..(last + 1 + keep).min(frames) * channels
}

/// One spoken part, decoded and without the silence the voice model pads it with.
fn trimmed(wav: Vec<u8>, speed: f32) -> Result<rodio::buffer::SamplesBuffer, String> {
    let sound = Decoder::new_wav(Cursor::new(wav)).map_err(|e| format!("The voice server sent sound that can't be read: {e}"))?;
    let (channels, rate) = (sound.channels(), sound.sample_rate());
    let samples: Vec<rodio::Sample> = sound.collect();
    let keep = trim_silence(&samples, channels.get() as usize, rate.get(), SILENCE, KEEP_MS);
    let paced = compress_pauses(&samples[keep], channels.get() as usize, rate.get(), PAUSE_LEVEL, MAX_PAUSE_MS);
    let spoken = time_stretch(&paced, channels.get() as usize, rate.get(), speed);
    Ok(rodio::buffer::SamplesBuffer::new(channels, rate, spoken))
}

/// Plays the parts of one text as they arrive, one after another on one
/// device, with only a breath between them: no device opened and closed, no
/// padding, between parts. Ends when `parts` is closed and all is played, or
/// on a stop. Blocks. Levels as `play_voice`.
pub fn play_voice_parts(parts: std::sync::mpsc::Receiver<Vec<u8>>, volume: f32, speed: f32, stops_before: u64, on_level: &dyn Fn(f32)) -> Result<(), String> {
    use std::sync::mpsc::TryRecvError;
    // Nothing is opened until the first part is there: the wait for it is silent anyway.
    let first = match parts.recv() {
        Ok(wav) => wav,
        Err(_) => return Ok(()),
    };
    let device = open_device()?;
    let player = Arc::new(Player::connect_new(device.mixer()));
    player.set_volume(volume.clamp(0.0, 1.0));
    {
        let mut speaking = SPEAKING.lock().unwrap_or_else(|e| e.into_inner());
        if stop_count() != stops_before {
            return Ok(());
        }
        if let Some(before) = speaking.replace(player.clone()) {
            before.stop();
        }
    }
    let _playing = Playing::start();
    let level = Arc::new(AtomicU32::new(0));
    let mut appended = 0usize;
    let mut append = |wav: Vec<u8>| -> Result<(), String> {
        let part = trimmed(wav, speed)?;
        if appended > 0 {
            let (channels, rate) = (part.channels(), part.sample_rate());
            let gap = vec![0.0; (rate.get() as usize * BETWEEN_MS as usize / 1000) * channels.get() as usize];
            player.append(rodio::buffer::SamplesBuffer::new(channels, rate, gap));
        }
        player.append(Metered::new(part, level.clone()));
        appended += 1;
        Ok(())
    };
    append(first)?;
    let mut open = true;
    loop {
        if stop_count() != stops_before {
            break;
        }
        if open {
            match parts.try_recv() {
                Ok(wav) => append(wav)?,
                Err(TryRecvError::Disconnected) => open = false,
                Err(TryRecvError::Empty) => {}
            }
        }
        if !open && player.empty() {
            break;
        }
        on_level(f32::from_bits(level.load(Ordering::Relaxed)));
        std::thread::sleep(LEVEL_EVERY);
    }
    let stops_now = stop_count();
    let mut left = DEVICE_TAIL;
    while left > Duration::ZERO && stop_count() == stops_now {
        std::thread::sleep(LEVEL_EVERY);
        left = left.saturating_sub(LEVEL_EVERY);
    }
    on_level(0.0);
    Ok(())
}

/// How long the sound device needs to play what it was given.
const DEVICE_TAIL: Duration = Duration::from_millis(350);

pub fn stop_voice() {
    let mut speaking = SPEAKING.lock().unwrap_or_else(|e| e.into_inner());
    STOPS.fetch_add(1, Ordering::SeqCst);
    if let Some(player) = speaking.take() {
        player.stop();
    }
}

/// The sound effects of the summons (scripts/make-sfx.py), by name.
pub fn effect(name: &str) -> Option<&'static [u8]> {
    macro_rules! sounds {
        ($($name:literal),*) => { match name { $($name => Some(&include_bytes!(concat!("../sounds/", $name, ".wav"))[..]),)* _ => None } };
    }
    sounds!("dice", "step", "land", "spin", "click", "pop", "miss", "green", "red", "whistle", "caught", "whoosh", "reveal3", "reveal4", "reveal5", "win", "reel")
}

/// Plays a short sound next to whatever else is playing: it never stops a voice.
/// Blocks until it has been heard.
pub fn play_effect(wav: &'static [u8], volume: f32) -> Result<(), String> {
    let sound = Decoder::new_wav(Cursor::new(wav)).map_err(|e| format!("A sound effect can't be read: {e}"))?;
    let device = open_device()?;
    let player = Player::connect_new(device.mixer());
    player.set_volume(volume.clamp(0.0, 1.0));
    player.append(sound);
    player.sleep_until_end();
    // The device still has the end to play.
    std::thread::sleep(DEVICE_TAIL);
    Ok(())
}

/// Two short notes, rising. Blocks.
pub fn chime() -> Result<(), String> {
    let device = open_device()?;
    let player = Player::connect_new(device.mixer());
    let note = |frequency: f32, ms: u64| {
        let length = Duration::from_millis(ms);
        SineWave::new(frequency).take_duration(length).fade_in(Duration::from_millis(5)).amplify(0.15).fade_out(length)
    };
    player.append(note(660.0, 300));
    player.append(note(880.0, 500));
    player.sleep_until_end();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// How often a signal crosses zero upwards, per second: its pitch, for a sine.
    fn pitch(samples: &[f32], rate: u32) -> f32 {
        let ups = samples.windows(2).filter(|w| w[0] < 0.0 && w[1] >= 0.0).count();
        ups as f32 * rate as f32 / samples.len() as f32
    }

    #[test]
    fn stretches_speech_in_time_and_keeps_its_pitch() {
        let rate = 24_000;
        let tone: Vec<f32> = (0..rate * 2).map(|i| (i as f32 * 220.0 * std::f32::consts::TAU / rate as f32).sin() * 0.5).collect();
        for speed in [0.75f32, 1.25, 1.5] {
            let out = time_stretch(&tone, 1, rate as u32, speed);
            let expected = tone.len() as f32 / speed;
            assert!((out.len() as f32 - expected).abs() / expected < 0.05, "{speed}: {} vs {expected}", out.len());
            let middle = &out[out.len() / 4..out.len() * 3 / 4];
            assert!((pitch(middle, rate as u32) - 220.0).abs() < 6.0, "{speed}: pitch {}", pitch(middle, rate as u32));
            // No clicks at the joins: neighbouring samples of a smooth tone stay close.
            let jump = middle.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0f32, f32::max);
            assert!(jump < 0.1, "{speed}: a jump of {jump}");
        }
        assert_eq!(time_stretch(&tone, 1, rate as u32, 1.0).len(), tone.len());
    }

    #[test]
    fn shortens_long_pauses_inside_speech_only() {
        let rate = 1000u32;
        let tone = |ms: usize| -> Vec<f32> { (0..ms).map(|i| (i as f32 * 0.9).sin() * 0.4).collect() };
        let silence = |ms: usize| vec![0.0f32; ms];
        // sound, a long pause (a full stop), sound, a short pause (a comma), sound
        let speech: Vec<f32> = [tone(300), silence(900), tone(300), silence(150), tone(300)].concat();
        let out = compress_pauses(&speech, 1, rate, 0.012, 260);
        // The long pause is now about 260 ms; the short one untouched.
        let removed = speech.len() - out.len();
        assert!((620..=660).contains(&removed), "removed {removed} ms");
        // The sound is all still there.
        let loud = |v: &[f32]| v.iter().filter(|s| s.abs() > 0.2).count();
        assert!(loud(&out) >= loud(&speech) - 20);
        // Silence at the ends isn't touched here (trim_silence does that).
        let padded: Vec<f32> = [silence(800), tone(200), silence(800)].concat();
        assert_eq!(compress_pauses(&padded, 1, rate, 0.012, 260).len(), padded.len());
    }

    #[test]
    fn trims_the_silence_round_a_spoken_part() {
        // 1 kHz mono: 100 ms silence, 50 ms sound, 200 ms silence.
        let mut samples = vec![0.001f32; 100];
        samples.extend(std::iter::repeat(0.5).take(50));
        samples.extend(std::iter::repeat(-0.002).take(200));
        let keep = trim_silence(&samples, 1, 1000, 0.012, 10);
        assert_eq!(keep, 90..160);
        // Stereo stays on frame boundaries.
        let stereo: Vec<f32> = samples.iter().flat_map(|&s| [s, s]).collect();
        let keep = trim_silence(&stereo, 2, 1000, 0.012, 10);
        assert_eq!((keep.start % 2, keep.end % 2), (0, 0));
        assert_eq!(trim_silence(&[0.0; 30], 1, 1000, 0.012, 10), 0..0);
    }

    fn silence(ms: usize) -> Vec<u8> {
        let data = vec![0; 24 * ms * 2];
        let mut wav = b"RIFF".to_vec();
        wav.extend((36 + data.len() as u32).to_le_bytes());
        wav.extend(b"WAVEfmt \x10\0\0\0\x01\0\x01\0");
        wav.extend(24_000u32.to_le_bytes());
        wav.extend(48_000u32.to_le_bytes());
        wav.extend(b"\x02\0\x10\0data");
        wav.extend((data.len() as u32).to_le_bytes());
        wav.extend(data);
        wav
    }

    #[test]
    fn every_effect_is_sound_that_can_be_read() {
        for name in ["dice", "step", "land", "spin", "click", "pop", "miss", "green", "red", "whistle", "caught", "whoosh", "reveal3", "reveal4", "reveal5", "win"] {
            let wav = effect(name).unwrap_or_else(|| panic!("{name} is missing"));
            Decoder::new_wav(Cursor::new(wav)).unwrap_or_else(|e| panic!("{name}: {e}"));
        }
        assert!(effect("nothing").is_none());
    }

    #[test]
    fn refuses_what_is_not_sound() {
        assert!(play_voice(b"{}".to_vec(), 1.0, stop_count(), &|_| {}).is_err());
    }

    #[test]
    fn measures_how_loud_the_sound_is_without_changing_it() {
        let tone: Vec<f32> = (0..4800).map(|i| 0.5 * (i as f32 * 0.1).sin()).collect();
        let source = rodio::buffer::SamplesBuffer::new(1.try_into().unwrap(), 24_000.try_into().unwrap(), tone.clone());
        let level = Arc::new(AtomicU32::new(0));
        let played: Vec<f32> = Metered::new(source, level.clone()).collect();
        assert_eq!(played, tone);
        let rms = f32::from_bits(level.load(Ordering::Relaxed));
        assert!((rms - 0.5 / 2f32.sqrt()).abs() < 0.02, "{rms}");
    }

    /// Silence, on the real device: cargo test live_sound -- --ignored
    #[test]
    #[ignore = "needs a sound device"]
    fn live_sound() {
        let begin = std::time::Instant::now();
        play_voice(silence(700), 1.0, stop_count(), &|_| {}).unwrap();
        assert!((600..1500).contains(&begin.elapsed().as_millis()), "{:?}", begin.elapsed());

        let begin = std::time::Instant::now();
        let stops = stop_count();
        let playing = std::thread::spawn(move || play_voice(silence(5000), 1.0, stops, &|_| {}));
        std::thread::sleep(Duration::from_millis(500));
        stop_voice();
        playing.join().unwrap().unwrap();
        assert!(begin.elapsed() < Duration::from_secs(2), "stops at once");
        play_voice(silence(5000), 1.0, stops, &|_| {}).unwrap();
        assert!(begin.elapsed() < Duration::from_secs(3), "stopped before it began");
    }
}
