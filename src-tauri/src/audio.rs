//! Plays sound. Not in the webview, because on Linux that stays silent without
//! extra GStreamer packages.

use rodio::source::{SineWave, Source};
use rodio::{Decoder, DeviceSinkBuilder, MixerDeviceSink, Player};
use std::io::Cursor;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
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

/// Opened for each sound, so that it goes to the device that is in use by then.
fn open_device() -> Result<MixerDeviceSink, String> {
    let mut device = DeviceSinkBuilder::open_default_sink().map_err(|e| format!("Couldn't open the sound device: {e}"))?;
    device.log_on_drop(false);
    Ok(device)
}

/// Passed to `play_voice`, so that a stop in between isn't missed.
pub fn stop_count() -> u64 {
    STOPS.load(Ordering::SeqCst)
}

/// Plays a WAV file until it ends or is stopped. Blocks.
pub fn play_voice(wav: Vec<u8>, volume: f32, stops_before: u64) -> Result<(), String> {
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
    player.append(sound);
    player.sleep_until_end();
    Ok(())
}

pub fn stop_voice() {
    let mut speaking = SPEAKING.lock().unwrap_or_else(|e| e.into_inner());
    STOPS.fetch_add(1, Ordering::SeqCst);
    if let Some(player) = speaking.take() {
        player.stop();
    }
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
    fn refuses_what_is_not_sound() {
        assert!(play_voice(b"{}".to_vec(), 1.0, stop_count()).is_err());
    }

    /// Silence, on the real device: cargo test live_sound -- --ignored
    #[test]
    #[ignore = "needs a sound device"]
    fn live_sound() {
        let begin = std::time::Instant::now();
        play_voice(silence(700), 1.0, stop_count()).unwrap();
        assert!((600..1500).contains(&begin.elapsed().as_millis()), "{:?}", begin.elapsed());

        let begin = std::time::Instant::now();
        let stops = stop_count();
        let playing = std::thread::spawn(move || play_voice(silence(5000), 1.0, stops));
        std::thread::sleep(Duration::from_millis(500));
        stop_voice();
        playing.join().unwrap().unwrap();
        assert!(begin.elapsed() < Duration::from_secs(2), "stops at once");
        play_voice(silence(5000), 1.0, stops).unwrap();
        assert!(begin.elapsed() < Duration::from_secs(3), "stopped before it began");
    }
}
