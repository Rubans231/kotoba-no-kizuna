//! Speech, from a local server with OpenAI's speech API: speech.cpp running
//! Qwen3-TTS.

use crate::engines::{self, Engine, Urgency};
use serde::Deserialize;
use serde_json::json;
use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::Duration;

pub fn base_url() -> String {
    std::env::var("VOICE_BASE_URL").unwrap_or_else(|_| "http://127.0.0.1:8190".to_string())
}

#[derive(Deserialize, Clone, PartialEq)]
pub struct Line {
    pub text: String,
    /// One of the model's speakers.
    pub speaker: String,
    /// "ja", "en", ... or "auto".
    pub language: String,
    /// How to say it, in words.
    pub delivery: String,
    /// The same line with the same seed sounds the same.
    pub seed: u32,
}

/// The last lines, so that hearing one again is free.
static SPOKEN: Mutex<VecDeque<(Line, Vec<u8>)>> = Mutex::new(VecDeque::new());
const KEPT_LINES: usize = 40;

/// One line as a WAV file, made now or earlier.
pub async fn speak(line: &Line) -> Result<Vec<u8>, String> {
    let spoken = || SPOKEN.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, audio)) = spoken().iter().find(|(known, _)| known == line) {
        return Ok(audio.clone());
    }
    let audio = request(line).await?;
    let mut lines = spoken();
    lines.push_back((line.clone(), audio.clone()));
    if lines.len() > KEPT_LINES {
        lines.pop_front();
    }
    Ok(audio)
}

/// Tries for a line. Qwen3-TTS sometimes babbles, repeats a sentence or draws
/// a word out for seconds: 6 of 48 lines measured, 2 of 8 with the app's seed.
const ATTEMPTS: u32 = 3;

/// The longest a line may take, from its text. Measured speech takes 0.17 to
/// 0.52 s for a Japanese character and up to 0.28 s for a Latin letter; the
/// failures took 1.4 to 2.2 s a character, or repeated themselves.
pub fn budget_seconds(text: &str) -> f64 {
    let wide = |c: char| ('\u{3040}'..='\u{30ff}').contains(&c) || ('\u{3400}'..='\u{9fff}').contains(&c) || ('\u{ac00}'..='\u{d7af}').contains(&c);
    1.5 + text.chars().map(|c| if wide(c) { 0.35 } else if c.is_alphanumeric() { 0.2 } else { 0.0 }).sum::<f64>()
}

/// A line within its budget: with the line's own seed if that works, else
/// with the next ones. If none does, the last try, cut at the budget.
async fn request(line: &Line) -> Result<Vec<u8>, String> {
    let _lease = engines::acquire(Engine::Voice, Urgency::Now).await?;
    let base = base_url();
    let url = format!("{}/v1/audio/speech", base.trim().trim_end_matches('/').trim_end_matches("/v1"));
    let mut audio = Vec::new();
    for attempt in 0..ATTEMPTS {
        let spoken = synthesize(&url, line, line.seed.wrapping_add(attempt)).await?;
        audio = spoken.audio;
        if !spoken.cut_short {
            break;
        }
    }
    Ok(audio)
}

struct Spoken {
    audio: Vec<u8>,
    /// Stopped at the budget, so not as it should sound.
    cut_short: bool,
}

async fn synthesize(url: &str, line: &Line, seed: u32) -> Result<Spoken, String> {
    let mut body = json!({
        "input": line.text,
        "voice": line.speaker,
        "language": line.language,
        "seed": seed,
        "response_format": "wav",
        "max_seconds": budget_seconds(&line.text),
    });
    if !line.delivery.trim().is_empty() {
        body["instructions"] = json!(line.delivery);
    }
    let mut answer = post(url, &body).await?;
    // Smaller models, such as Qwen3-TTS 0.6B, refuse directions for the delivery.
    if answer.status == reqwest::StatusCode::BAD_REQUEST && body.get("instructions").is_some() && mentions(&answer.body, "instructions") {
        body.as_object_mut().map(|fields| fields.remove("instructions"));
        answer = post(url, &body).await?;
    }
    if !answer.status.is_success() {
        return Err(format!("The voice server returned an error ({}): {}", answer.status, String::from_utf8_lossy(&answer.body)));
    }
    Ok(Spoken { cut_short: answer.stop.as_deref() == Some("max_seconds"), audio: answer.body })
}

fn mentions(answer: &[u8], word: &str) -> bool {
    String::from_utf8_lossy(answer).contains(word)
}

struct Answer {
    status: reqwest::StatusCode,
    body: Vec<u8>,
    /// Why it stopped speaking: "complete", or a limit such as "max_seconds".
    stop: Option<String>,
}

async fn post(url: &str, body: &serde_json::Value) -> Result<Answer, String> {
    let response = reqwest::Client::new()
        .post(url)
        .json(body)
        .timeout(Duration::from_secs(120))
        .send()
        .await
        .map_err(|e| format!("Couldn't reach the voice server at {url}: {e}. Is it installed? See docs/voices.md."))?;
    let status = response.status();
    let stop = response.headers().get("x-speech-stop").and_then(|value| value.to_str().ok()).map(String::from);
    let body = response.bytes().await.map_err(|e| format!("The voice server stopped in the middle: {e}"))?;
    Ok(Answer { status, body: body.to_vec(), stop })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    /// A server that answers once, and returns what it was asked.
    async fn fake_server(status: &'static str, body: &'static [u8]) -> (String, tokio::task::JoinHandle<String>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let asked = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let mut request = String::new();
            let mut buffer = [0; 4096];
            while !request.contains("\"voice\"") {
                let read = stream.read(&mut buffer).await.unwrap();
                request.push_str(&String::from_utf8_lossy(&buffer[..read]));
            }
            let head = format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
            stream.write_all(head.as_bytes()).await.unwrap();
            stream.write_all(body).await.unwrap();
            request
        });
        (address, asked)
    }

    fn line(delivery: &str) -> Line {
        Line { text: "おはよう".into(), speaker: "ono_anna".into(), language: "ja".into(), delivery: delivery.into(), seed: 7 }
    }

    // One test, because the address is in the process's environment.
    #[tokio::test]
    async fn asks_as_documented_and_only_once() {
        let (address, asked) = fake_server("200 OK", b"RIFF").await;
        std::env::set_var("VOICE_BASE_URL", &address);
        assert_eq!(speak(&line("Speak softly.")).await.unwrap(), b"RIFF");
        let request = asked.await.unwrap();
        // The server is gone by now.
        assert_eq!(speak(&line("Speak softly.")).await.unwrap(), b"RIFF");
        assert!(request.starts_with("POST /v1/audio/speech"), "{request}");
        let body: serde_json::Value = serde_json::from_str(request.split("\r\n\r\n").nth(1).unwrap()).unwrap();
        let expected = json!({
            "input": "おはよう", "voice": "ono_anna", "language": "ja", "seed": 7,
            "response_format": "wav", "instructions": "Speak softly.", "max_seconds": 1.5 + 4.0 * 0.35,
        });
        assert_eq!(body, expected);

        let (address, asked) = fake_server("400 Bad Request", b"unknown voice").await;
        std::env::set_var("VOICE_BASE_URL", &address);
        assert!(speak(&line(" ")).await.unwrap_err().contains("unknown voice"));
        assert!(!asked.await.unwrap().contains("instructions"));
        std::env::remove_var("VOICE_BASE_URL");
    }

    /// A model that refuses directions still speaks, without them. With
    /// Qwen3-TTS 0.6B served at VOICE_BASE_URL:
    ///   cargo test live_voice_without_directions -- --ignored
    /// Lines measured with Qwen3-TTS 1.7B (seconds), and whether they failed.
    #[test]
    fn the_budget_lets_speech_through_and_stops_failures() {
        let measured = [
            ("今日は何を勉強しようか。", 3.0, false),
            ("今日は何を勉強しようか。", 4.8, false),
            ("今日は何を勉強しようか。", 5.6, true), // said twice
            ("おはよう！", 1.5, false),
            ("おはよう！", 5.5, true), // babble
            ("おはよう！", 6.4, true),
            ("この単語は「図書館」っていう意味だよ。", 4.8, false),
            ("この単語は「図書館」っていう意味だよ。", 22.5, true),
            ("ねえ、聞いてる？", 3.1, false),
            ("ねえ、聞いてる？", 11.5, true),
            ("Good to see you. Shall we pick up where we left off?", 5.0, false),
            ("That means library.", 4.6, false),
        ];
        for (text, seconds, failed) in measured {
            assert_eq!(seconds > budget_seconds(text), failed, "{text}: {seconds} s, budget {}", budget_seconds(text));
        }
    }

    #[tokio::test]
    #[ignore = "needs a voice server with Qwen3-TTS 0.6B"]
    async fn live_voice_without_directions() {
        let audio = speak(&line("Speak softly, almost whispering.")).await.unwrap();
        assert_eq!(&audio[..4], b"RIFF");
    }

    /// Lines that failed with seed 20, the app's, now come back within their
    /// budget. With Qwen3-TTS 1.7B at VOICE_BASE_URL:
    ///   cargo test live_voice_within_budget -- --ignored --nocapture
    #[tokio::test]
    #[ignore = "needs a voice server with Qwen3-TTS 1.7B"]
    async fn live_voice_within_budget() {
        use rodio::Source;
        for text in ["おはよう！", "ねえ、聞いてる？"] {
            let line = Line { text: text.into(), speaker: "ono_anna".into(), language: "ja".into(), delivery: String::new(), seed: 20 };
            let begin = std::time::Instant::now();
            let wav = speak(&line).await.unwrap();
            let seconds = rodio::Decoder::new_wav(std::io::Cursor::new(wav)).unwrap().total_duration().unwrap().as_secs_f64();
            println!("{text}: {seconds:.1} s of speech, made in {:.1?}", begin.elapsed());
            assert!(seconds <= budget_seconds(text) + 0.1, "{seconds} s");
        }
    }
}
