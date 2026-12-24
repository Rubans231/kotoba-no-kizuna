//! Downloads models and engines when the player asks for them, never by
//! itself. Separate from the permission for the web in Settings > Network:
//! pressing Download is the permission.
//!
//! Only from Hugging Face and GitHub, and every file is checked against the
//! SHA-256 it is known by before it is used.

use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

/// Where downloads may start, and the hosts these send the file from.
const HOSTS: &[&str] = &["huggingface.co", "hf.co", "github.com", "githubusercontent.com"];

fn allowed(url: &url::Url) -> bool {
    url.scheme() == "https"
        && url
            .host_str()
            .is_some_and(|host| HOSTS.iter().any(|allowed| host == *allowed || host.ends_with(&format!(".{allowed}"))))
}

/// What is being downloaded, by ID; removing an ID cancels it.
static RUNNING: Mutex<Option<HashSet<String>>> = Mutex::new(None);

fn running() -> std::sync::MutexGuard<'static, Option<HashSet<String>>> {
    RUNNING.lock().unwrap_or_else(|e| e.into_inner())
}

fn is_running(id: &str) -> bool {
    running().as_ref().is_some_and(|ids| ids.contains(id))
}

pub fn cancel(id: &str) {
    if let Some(ids) = running().as_mut() {
        ids.remove(id);
    }
}

pub struct File<'a> {
    /// For progress and cancelling.
    pub id: &'a str,
    pub url: &'a str,
    pub sha256: &'a str,
    /// In bytes; 0 when it isn't known, and then only the SHA-256 says whether it is there.
    pub size: u64,
    pub dest: &'a Path,
}

fn part_of(dest: &Path) -> PathBuf {
    let mut name = dest.file_name().unwrap_or_default().to_os_string();
    name.push(".part");
    dest.with_file_name(name)
}

/// Downloads `file` to its destination, continuing an interrupted download.
/// Calls `progress(done, total)` in bytes. Does nothing if it is there already.
pub async fn download(file: File<'_>, progress: impl Fn(u64, u64)) -> Result<(), String> {
    if file.size > 0 && file.dest.metadata().is_ok_and(|m| m.len() == file.size) {
        return Ok(());
    }
    if file.size == 0 && already_there(file.dest, file.sha256)? {
        return Ok(());
    }
    let url = url::Url::parse(file.url).map_err(|e| format!("{} isn't an address: {e}", file.url))?;
    if !allowed(&url) {
        return Err(format!("Downloads only come from Hugging Face and GitHub, not {url}."));
    }
    if let Some(dir) = file.dest.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("Couldn't create {}: {e}", dir.display()))?;
    }
    running().get_or_insert_with(HashSet::new).insert(file.id.to_string());
    let result = fetch(&file, url, &progress).await;
    cancel(file.id);
    result
}

async fn fetch(file: &File<'_>, url: url::Url, progress: &impl Fn(u64, u64)) -> Result<(), String> {
    let part = part_of(file.dest);
    let mut hasher = Sha256::new();
    let mut done = hash_existing(&part, &mut hasher)?;
    if file.size > 0 && done > file.size {
        std::fs::remove_file(&part).map_err(|e| e.to_string())?;
        (hasher, done) = (Sha256::new(), 0);
    }

    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() > 10 || !allowed(attempt.url()) {
                attempt.stop()
            } else {
                attempt.follow()
            }
        }))
        .connect_timeout(Duration::from_secs(20))
        .read_timeout(Duration::from_secs(60))
        .user_agent(concat!("kotoba-no-kizuna/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| e.to_string())?;
    let mut request = client.get(url.clone());
    if done > 0 {
        request = request.header(reqwest::header::RANGE, format!("bytes={done}-"));
    }
    let mut response = request.send().await.map_err(|e| format!("Couldn't download {url}: {e}"))?;
    let status = response.status();
    if done > 0 && status == reqwest::StatusCode::OK {
        // The server starts over.
        (hasher, done) = (Sha256::new(), 0);
    } else if !status.is_success() {
        return Err(format!("Couldn't download {url}: the server answered {status}."));
    }
    // Without a known size, the server says how much is coming.
    let total = if file.size > 0 { file.size } else { done + response.content_length().unwrap_or(0) };
    let mut out = std::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(done > 0)
        .truncate(done == 0)
        .open(&part)
        .map_err(|e| format!("Couldn't write {}: {e}", part.display()))?;

    while let Some(chunk) = response.chunk().await.map_err(|e| format!("The download stopped: {e}. Try again to continue it."))? {
        if !is_running(file.id) {
            return Err("Cancelled.".into());
        }
        out.write_all(&chunk).map_err(|e| format!("Couldn't write {}: {e}", part.display()))?;
        hasher.update(&chunk);
        done += chunk.len() as u64;
        progress(done, total);
    }
    out.sync_all().map_err(|e| e.to_string())?;
    drop(out);

    let sha256 = format!("{:x}", hasher.finalize());
    if !sha256.eq_ignore_ascii_case(file.sha256) {
        let _ = std::fs::remove_file(&part);
        return Err(format!("{} arrived damaged or changed (SHA-256 {sha256}). It was deleted; try again.", url));
    }
    std::fs::rename(&part, file.dest).map_err(|e| format!("Couldn't move {} into place: {e}", part.display()))
}

/// Whether `dest` is there with the SHA-256 it should have.
fn already_there(dest: &Path, sha256: &str) -> Result<bool, String> {
    if !dest.is_file() {
        return Ok(false);
    }
    let mut hasher = Sha256::new();
    hash_existing(dest, &mut hasher)?;
    Ok(format!("{:x}", hasher.finalize()).eq_ignore_ascii_case(sha256))
}

/// Hashes what an interrupted download left. Returns its length.
fn hash_existing(part: &Path, hasher: &mut Sha256) -> Result<u64, String> {
    let Ok(mut existing) = std::fs::File::open(part) else { return Ok(0) };
    let mut buffer = vec![0; 1 << 20];
    let mut length = 0;
    loop {
        let read = existing.read(&mut buffer).map_err(|e| e.to_string())?;
        if read == 0 {
            return Ok(length);
        }
        hasher.update(&buffer[..read]);
        length += read as u64;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_of_unknown_size_that_is_there_intact_is_not_downloaded() {
        let dir = std::env::temp_dir().join(format!("kotoba-dl-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let dest = dir.join("model.onnx");
        std::fs::write(&dest, b"weights").unwrap();
        let sha = format!("{:x}", Sha256::digest(b"weights"));
        // A URL that could never be fetched: it must not be tried.
        let file = File { id: "t", url: "https://huggingface.co/none", sha256: &sha, size: 0, dest: &dest };
        let done = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(download(file, |_, _| {}));
        assert!(done.is_ok(), "{done:?}");
        assert!(already_there(&dest, &sha).unwrap());
        assert!(!already_there(&dest, "00").unwrap());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_from_known_hosts_over_https() {
        let ok = |url: &str| allowed(&url::Url::parse(url).unwrap());
        assert!(ok("https://huggingface.co/ggml-org/x/resolve/main/a.gguf"));
        assert!(ok("https://cas-bridge.xethub.hf.co/xet-bridge-us/abc"));
        assert!(ok("https://release-assets.githubusercontent.com/a"));
        assert!(!ok("http://huggingface.co/a"));
        assert!(!ok("https://huggingface.co.evil.example/a"));
        assert!(!ok("https://evilgithub.com/a"));
    }

    #[tokio::test]
    async fn refuses_other_hosts_before_connecting() {
        let dest = std::env::temp_dir().join("kotoba-download-test.bin");
        let file = File { id: "x", url: "https://example.com/model.gguf", sha256: "00", size: 1, dest: &dest };
        assert!(download(file, |_, _| {}).await.unwrap_err().contains("only come from"));
    }

    /// A real file from Hugging Face: cargo test live_download -- --ignored
    #[tokio::test]
    #[ignore = "downloads from the internet"]
    async fn live_download() {
        const URL: &str = "https://huggingface.co/google/siglip2-base-patch16-512/resolve/main/config.json";
        let dest = std::env::temp_dir().join(format!("kotoba-{}.json", uuid::Uuid::new_v4()));
        let file = File {
            id: "live",
            url: URL,
            sha256: "",
            size: 276,
            dest: &dest,
        };
        let error = download(file, |_, _| {}).await.unwrap_err();
        assert!(error.contains("damaged"), "the hash is checked: {error}");
        assert!(!part_of(&dest).exists(), "and the damaged file removed");

        let file = File { id: "live", url: URL, sha256: "a15bc39fbcd92498dea6d5d3cb2b0d8b9ba389d6a3f2b565ea66128a2d141934", size: 276, dest: &dest };
        download(file, |_, _| {}).await.unwrap();
        assert_eq!(std::fs::metadata(&dest).unwrap().len(), 276);
        std::fs::remove_file(dest).unwrap();
    }
}
