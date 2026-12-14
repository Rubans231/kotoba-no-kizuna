//! The voice server.

pub fn base_url() -> String {
    std::env::var("VOICE_BASE_URL").unwrap_or_else(|_| "http://127.0.0.1:8190".to_string())
}
