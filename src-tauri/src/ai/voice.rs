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

async fn request(line: &Line) -> Result<Vec<u8>, String> {
    let _lease = engines::acquire(Engine::Voice, Urgency::Now).await?;
    let base = base_url();
    let url = format!("{}/v1/audio/speech", base.trim().trim_end_matches('/').trim_end_matches("/v1"));
    let mut body = json!({
        "input": line.text,
        "voice": line.speaker,
        "language": line.language,
        "seed": line.seed,
        "response_format": "wav",
    });
    if !line.delivery.trim().is_empty() {
        body["instructions"] = json!(line.delivery);
    }
    let (status, audio) = post(&url, &body).await?;
    // Smaller models, such as Qwen3-TTS 0.6B, refuse directions for the delivery.
    let (status, audio) = if status == reqwest::StatusCode::BAD_REQUEST && body.get("instructions").is_some() && mentions(&audio, "instructions") {
        body.as_object_mut().map(|fields| fields.remove("instructions"));
        post(&url, &body).await?
    } else {
        (status, audio)
    };
    if !status.is_success() {
        return Err(format!("The voice server returned an error ({status}): {}", String::from_utf8_lossy(&audio)));
    }
    Ok(audio)
}

fn mentions(answer: &[u8], word: &str) -> bool {
    String::from_utf8_lossy(answer).contains(word)
}

async fn post(url: &str, body: &serde_json::Value) -> Result<(reqwest::StatusCode, Vec<u8>), String> {
    let response = reqwest::Client::new()
        .post(url)
        .json(body)
        .timeout(Duration::from_secs(120))
        .send()
        .await
        .map_err(|e| format!("Couldn't reach the voice server at {url}: {e}. Is it installed? See docs/voices.md."))?;
    let status = response.status();
    let audio = response.bytes().await.map_err(|e| format!("The voice server stopped in the middle: {e}"))?;
    Ok((status, audio.to_vec()))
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
            "response_format": "wav", "instructions": "Speak softly.",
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
    #[tokio::test]
    #[ignore = "needs a voice server with Qwen3-TTS 0.6B"]
    async fn live_voice_without_directions() {
        let audio = speak(&line("Speak softly, almost whispering.")).await.unwrap();
        assert_eq!(&audio[..4], b"RIFF");
    }
}
