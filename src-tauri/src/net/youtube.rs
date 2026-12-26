use super::{require, Page, SearchResult};
use serde_json::Value;
use std::path::Path;
use std::time::Duration;
use tokio::process::Command;
use url::Url;

/// YouTube has no open interface for transcripts, and changes often. yt-dlp
/// keeps up with it, so it is used when the player has it installed.
async fn yt_dlp(args: &[&str]) -> Result<String, String> {
    let mut command = Command::new("yt-dlp");
    // Often a Python program.
    crate::engines::child_env::clean(command.as_std_mut());
    let run = command
        .args(["--ignore-config", "--no-playlist", "--no-warnings"])
        .args(args)
        .kill_on_drop(true)
        .output();
    let output = tokio::time::timeout(Duration::from_secs(60), run)
        .await
        .map_err(|_| "yt-dlp took too long".to_string())?
        .map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => "YouTube needs yt-dlp. Install it (https://github.com/yt-dlp/yt-dlp) and restart the app.".to_string(),
            _ => format!("Couldn't start yt-dlp: {e}"),
        })?;
    if !output.status.success() {
        let errors = String::from_utf8_lossy(&output.stderr);
        return Err(format!("yt-dlp: {}", errors.lines().last().unwrap_or("failed")));
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

pub async fn search_videos(query: &str, count: usize) -> Result<Vec<SearchResult>, String> {
    require(|p| p.youtube, "YouTube")?;
    let search = format!("ytsearch{count}:{query}");
    let found = yt_dlp(&["--flat-playlist", "--dump-json", "--", &search]).await?;
    Ok(found
        .lines()
        .filter_map(|line| serde_json::from_str::<Value>(line).ok())
        .filter_map(|video| {
            let minutes = video["duration"].as_f64().map(|s| format!(", {} min", (s / 60.0).ceil())).unwrap_or_default();
            Some(SearchResult {
                title: video["title"].as_str()?.to_string(),
                url: format!("https://www.youtube.com/watch?v={}", video["id"].as_str()?),
                snippet: format!("Video by {}{minutes}", video["channel"].as_str().unwrap_or("unknown")),
            })
        })
        .collect())
}

/// The 11 characters that name a video, from any kind of YouTube link.
fn video_id(address: &str) -> Option<String> {
    let url = Url::parse(address).ok()?;
    let host = url.host_str()?.trim_start_matches("www.").trim_start_matches("m.");
    let mut path = url.path_segments()?;
    let id = match (host, path.next()?) {
        ("youtu.be", id) => id.to_string(),
        ("youtube.com", "watch") => url.query_pairs().find(|(name, _)| name == "v")?.1.to_string(),
        ("youtube.com", "shorts" | "live" | "embed") => path.next()?.to_string(),
        _ => return None,
    };
    let valid = id.len() == 11 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    valid.then_some(id)
}

/// What is said in a video. Prefers subtitles written by people in `language`,
/// then in any language, then automatic ones in the language of the video.
pub async fn transcript(address: &str, language: &str) -> Result<Page, String> {
    require(|p| p.youtube, "YouTube")?;
    let id = video_id(address).ok_or_else(|| format!("{address} is not a YouTube video"))?;
    let url = format!("https://www.youtube.com/watch?v={id}");
    let info: Value = serde_json::from_str(&yt_dlp(&["--skip-download", "--dump-json", "--", &url]).await?)
        .map_err(|e| format!("Couldn't read what yt-dlp says about the video: {e}"))?;
    let title = info["title"].as_str().unwrap_or(&url).to_string();
    let track = choose_track(&info, language).ok_or_else(|| format!("\"{title}\" has no subtitles"))?;

    let dir = std::env::temp_dir().join(format!("kotoba-subtitles-{}", uuid::Uuid::new_v4()));
    let template = dir.join("video").to_string_lossy().to_string();
    let args =
        ["--skip-download", "--write-subs", "--write-auto-subs", "--sub-langs", &track, "--sub-format", "vtt", "-o", &template, "--", &url];
    let result = match yt_dlp(&args).await {
        Ok(_) => read_subtitles(&dir),
        Err(e) => Err(e),
    };
    let _ = std::fs::remove_dir_all(&dir);
    Ok(Page { title, url, text: result? })
}

fn choose_track(info: &Value, language: &str) -> Option<String> {
    let names = |key: &str| -> Vec<String> {
        let tracks = info[key].as_object();
        tracks.map(|t| t.keys().filter(|name| *name != "live_chat").cloned().collect()).unwrap_or_default()
    };
    let in_language = |names: &[String], language: &str| {
        names.iter().find(|name| name.split('-').next() == Some(language)).cloned()
    };
    let written = names("subtitles");
    let automatic = names("automatic_captions");
    in_language(&written, language)
        .or_else(|| written.first().cloned())
        .or_else(|| automatic.iter().find(|name| name.ends_with("-orig")).cloned())
        .or_else(|| in_language(&automatic, info["language"].as_str().unwrap_or(language)))
}

fn read_subtitles(dir: &Path) -> Result<String, String> {
    let file = std::fs::read_dir(dir)
        .ok()
        .and_then(|entries| entries.flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|e| e == "vtt")))
        .ok_or("yt-dlp didn't save the subtitles")?;
    let text = plain_text(&std::fs::read_to_string(file).map_err(|e| e.to_string())?);
    if text.is_empty() { Err("The subtitles are empty".to_string()) } else { Ok(text) }
}

/// Automatic subtitles repeat each line while the next one scrolls in.
fn plain_text(vtt: &str) -> String {
    let mut lines: Vec<String> = Vec::new();
    for line in vtt.lines().skip_while(|line| !line.contains("-->")) {
        if line.contains("-->") {
            continue;
        }
        let mut inside_tag = false;
        let text: String = line
            .chars()
            .filter(|&c| {
                let keep = !inside_tag && c != '<';
                inside_tag = if c == '<' { true } else { inside_tag && c != '>' };
                keep
            })
            .collect();
        let text = text.replace("&amp;", "&").replace("&nbsp;", " ").replace("&gt;", ">").replace("&lt;", "<");
        let text = text.trim();
        if !text.is_empty() && lines.last().map(String::as_str) != Some(text) {
            lines.push(text.to_string());
        }
    }
    // A paragraph every few lines, so that the text can be split.
    lines.chunks(8).map(|chunk| chunk.join(" ")).collect::<Vec<_>>().join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn recognises_video_links() {
        let id = Some("dQw4w9WgXcQ".to_string());
        for link in ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3", "https://youtu.be/dQw4w9WgXcQ?si=x", "https://m.youtube.com/shorts/dQw4w9WgXcQ"] {
            assert_eq!(video_id(link), id, "{link}");
        }
        for link in ["https://evil.example/watch?v=dQw4w9WgXcQ", "https://youtu.be/--exec", "https://www.youtube.com/@channel", "x"] {
            assert_eq!(video_id(link), None, "{link}");
        }
    }

    #[test]
    fn prefers_written_subtitles() {
        let info = json!({ "language": "en", "subtitles": { "live_chat": [], "de": [], "ja": [] }, "automatic_captions": { "en-orig": [], "en": [] } });
        assert_eq!(choose_track(&info, "ja").unwrap(), "ja");
        assert_eq!(choose_track(&info, "en").unwrap(), "de");
        let automatic = json!({ "language": "en", "subtitles": {}, "automatic_captions": { "fr": [], "en-orig": [] } });
        assert_eq!(choose_track(&automatic, "ja").unwrap(), "en-orig");
        assert_eq!(choose_track(&json!({}), "en"), None);
    }

    #[test]
    fn joins_scrolling_subtitles() {
        let vtt = "WEBVTT\nKind: captions\n\n00:00.000 --> 00:02.000\nhello<00:01.000><c> there</c>\n\n00:02.000 --> 00:03.000\nhello there\n\n00:03.000 --> 00:04.000\nhello there\nit&amp;s me\n";
        assert_eq!(plain_text(vtt), "hello there it&s me");
    }
}
