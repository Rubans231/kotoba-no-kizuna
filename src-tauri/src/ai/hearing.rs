//! Speech recognition, from a local server with OpenAI's transcription API:
//! speech.cpp running Qwen3-ASR, which tells Japanese and English apart by
//! itself, also within one utterance.

use crate::engines::{self, Engine, Urgency};
use crate::microphone;
use std::time::Duration;

pub fn base_url() -> String {
    std::env::var("HEARING_BASE_URL").unwrap_or_else(|_| "http://127.0.0.1:8196".to_string())
}

/// What recognition models write when there was only noise: the ends of the
/// videos they learnt from.
const HEARD_IN_SILENCE: &[&str] = &[
    "ご視聴ありがとうございました",
    "ご清聴ありがとうございました",
    "チャンネル登録よろしくお願いします",
    "おやすみなさい",
    "字幕",
    "音楽",
    "thank you for watching",
    "thanks for watching",
    "thank you",
    "you",
    "music",
    "silence",
    "blank_audio",
];

/// Without what was only noise. Empty if nothing was said.
pub fn clean(text: &str) -> String {
    let text = text.trim();
    let bare: String = text
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || (*c as u32) > 0x3000)
        .filter(|c| !"。、！？「」（）【】♪".contains(*c))
        .collect::<String>()
        .to_lowercase();
    let only_noise = HEARD_IN_SILENCE.iter().any(|phrase| bare == phrase.replace(' ', ""));
    if bare.is_empty() || only_noise {
        String::new()
    } else {
        text.to_string()
    }
}

/// What was said. `language` is a hint like "ja"; empty to let the model tell.
pub async fn transcribe(samples: &[f32], language: &str) -> Result<String, String> {
    // One at a time, so that what was said first arrives first.
    static IN_ORDER: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _turn = IN_ORDER.lock().await;
    let _lease = engines::acquire(Engine::Hearing, Urgency::Now).await?;
    let url = format!("{}/v1/audio/transcriptions", base_url().trim().trim_end_matches('/').trim_end_matches("/v1"));
    let file = reqwest::multipart::Part::bytes(microphone::wav(samples))
        .file_name("speech.wav")
        .mime_str("audio/wav")
        .map_err(|e| e.to_string())?;
    // speech.cpp refuses fields it doesn't know, such as `temperature`.
    let mut form = reqwest::multipart::Form::new().part("file", file).text("response_format", "json");
    if !language.trim().is_empty() {
        form = form.text("language", language.trim().to_string());
    }
    let response = reqwest::Client::new()
        .post(&url)
        .multipart(form)
        .timeout(Duration::from_secs(60))
        .send()
        .await
        .map_err(|e| format!("Couldn't reach speech recognition at {url}: {e}. See Settings > Engines."))?;
    let status = response.status();
    let body = response.text().await.map_err(|e| format!("Speech recognition stopped in the middle: {e}"))?;
    if !status.is_success() {
        return Err(format!("Speech recognition returned an error ({status}): {body}"));
    }
    let text = serde_json::from_str::<serde_json::Value>(&body)
        .ok()
        .and_then(|json| json["text"].as_str().map(String::from))
        .ok_or_else(|| format!("Speech recognition answered something unexpected: {body}"))?;
    Ok(clean(&text))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drops_what_models_write_for_noise() {
        assert_eq!(clean(" ご視聴ありがとうございました。"), "");
        assert_eq!(clean("Thanks for watching!"), "");
        assert_eq!(clean("[BLANK_AUDIO]"), "");
        assert_eq!(clean("(音楽)"), "");
        assert_eq!(clean("…"), "");
    }

    #[test]
    fn keeps_what_was_said() {
        assert_eq!(clean(" 今日は何を勉強する？ "), "今日は何を勉強する？");
        assert_eq!(clean("Thank you, Rin. What does 猫 mean?"), "Thank you, Rin. What does 猫 mean?");
    }

    /// Speaks sentences with the voice server and recognizes them again, through
    /// the same resampling as the microphone. With both servers running:
    ///   cargo test live_hearing -- --ignored --nocapture
    #[tokio::test]
    #[ignore = "needs the voice and speech recognition servers"]
    async fn live_hearing() {
        use rodio::Source;
        for (text, language, expected) in [("今日は何を勉強しようか。", "ja", "勉強"), ("What does this word mean?", "en", "word")] {
            let line = crate::ai::voice::Line { text: text.into(), speaker: "ono_anna".into(), language: language.into(), delivery: String::new(), seed: 1 };
            let wav = crate::ai::voice::speak(&line).await.unwrap();
            let sound = rodio::Decoder::new_wav(std::io::Cursor::new(wav)).unwrap();
            let (rate, channels) = (sound.sample_rate().get(), sound.channels().get() as usize);
            let samples: Vec<f32> = sound.collect();
            let mut resampler = microphone::Resampler::new(rate, microphone::RATE);
            let mut speech = Vec::new();
            for frame in samples.chunks(channels) {
                resampler.push(frame.iter().sum::<f32>() / channels as f32, |s| speech.push(s));
            }
            let begin = std::time::Instant::now();
            let heard = transcribe(&speech, "").await.unwrap();
            println!("{text} -> {heard} ({:.2?} for {:.1} s of speech)", begin.elapsed(), speech.len() as f32 / microphone::RATE as f32);
            assert!(heard.contains(expected), "{heard}");
        }
    }
}
