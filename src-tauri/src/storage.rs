//! What the app's pictures and videos take on disk, and removing the ones no
//! longer used (Settings > Storage). Which ones are used is decided by the
//! frontend, from the database; this side lists files and deletes them, and
//! only ever inside the folders the app writes to:
//!
//! - `<app data>/generated_images/`, everything the app keeps;
//! - ComfyUI's `output/kotoba_app/`, where every render lands before the app
//!   copies it into its own folder (the copy is what is used, never this);
//! - ComfyUI's `input/`, only the images the app uploaded as references
//!   (named by a UUID, or `kotoba_...`), never the player's own.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaFile {
    pub path: String,
    pub bytes: u64,
    /// Milliseconds since the epoch.
    pub modified: u64,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MediaScan {
    /// Under generated_images.
    pub images: Vec<MediaFile>,
    /// ComfyUI's copies and uploads of the app's images.
    pub comfy: Vec<MediaFile>,
    /// Where those are, to show; None if ComfyUI's folder isn't found.
    pub comfy_dir: Option<String>,
}

#[derive(Serialize, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Freed {
    pub files: u64,
    pub bytes: u64,
}

fn file_of(path: &Path) -> Option<MediaFile> {
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() {
        return None;
    }
    let modified = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64;
    Some(MediaFile { path: path.to_string_lossy().into_owned(), bytes: meta.len(), modified })
}

/// Every file under `dir`, at any depth. Nothing if it isn't there.
pub fn files_under(dir: &Path) -> Vec<MediaFile> {
    let mut found = Vec::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(next) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&next) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            // Symlinks aren't followed: a link out of the folder mustn't make its target look like ours.
            match entry.file_type() {
                Ok(kind) if kind.is_dir() => stack.push(path),
                Ok(kind) if kind.is_file() => found.extend(file_of(&path)),
                _ => {}
            }
        }
    }
    found
}

/// Whether a file in ComfyUI's input folder is one the app uploaded: the app's
/// images are named by a UUID (`<uuid>.png`, `<uuid>_cutout.png`) or `kotoba_...`.
pub fn uploaded_by_app(name: &str) -> bool {
    if name.starts_with("kotoba_") {
        return true;
    }
    let stem = name.split('.').next().unwrap_or("");
    let stem = stem.strip_suffix("_cutout").unwrap_or(stem);
    uuid::Uuid::parse_str(stem).is_ok() && stem.len() == 36
}

/// The app's files in ComfyUI's folders: all of output/kotoba_app, and the uploads in input.
pub fn comfy_files(output: &Path, input: &Path) -> Vec<MediaFile> {
    let mut found = files_under(&output.join("kotoba_app"));
    if let Ok(entries) = std::fs::read_dir(input) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if entry.file_type().is_ok_and(|t| t.is_file()) && uploaded_by_app(&name) {
                found.extend(file_of(&entry.path()));
            }
        }
    }
    found
}

/// Whether `path` may be deleted: an existing file inside one of `roots`, after
/// resolving `..` and links, and (for ComfyUI's input folder) one of the app's uploads.
pub fn deletable(path: &Path, roots: &[PathBuf], comfy_input: Option<&Path>) -> bool {
    let Ok(real) = path.canonicalize() else { return false };
    if !real.is_file() {
        return false;
    }
    let inside = |root: &Path| root.canonicalize().is_ok_and(|root| real.starts_with(root));
    if roots.iter().any(|root| inside(root)) {
        return true;
    }
    comfy_input.is_some_and(|input| {
        inside(input) && real.parent().and_then(|p| p.canonicalize().ok()) == input.canonicalize().ok() && real.file_name().is_some_and(|n| uploaded_by_app(&n.to_string_lossy()))
    })
}

/// Deletes the files that may be deleted; the rest are skipped. Says what was freed.
pub fn delete(paths: &[String], roots: &[PathBuf], comfy_input: Option<&Path>) -> Freed {
    let mut freed = Freed::default();
    for path in paths {
        let path = Path::new(path);
        if !deletable(path, roots, comfy_input) {
            continue;
        }
        let bytes = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
        if std::fs::remove_file(path).is_ok() {
            freed.files += 1;
            freed.bytes += bytes;
        }
    }
    freed
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("kotoba-storage-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn lists_files_at_any_depth() {
        let dir = temp("list");
        std::fs::create_dir_all(dir.join("a/b")).unwrap();
        std::fs::write(dir.join("one.png"), b"12345").unwrap();
        std::fs::write(dir.join("a/b/two.png"), b"12").unwrap();
        let mut files = files_under(&dir);
        files.sort_by(|x, y| x.path.cmp(&y.path));
        assert_eq!(files.len(), 2);
        assert_eq!(files.iter().map(|f| f.bytes).sum::<u64>(), 7);
        assert!(files_under(&dir.join("nowhere")).is_empty());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn knows_the_app_s_uploads_from_the_player_s_own() {
        assert!(uploaded_by_app("3f2b8c1e-2d4a-4b7e-9c1a-0e5f6a7b8c9d.png"));
        assert!(uploaded_by_app("3f2b8c1e-2d4a-4b7e-9c1a-0e5f6a7b8c9d_cutout.png"));
        assert!(uploaded_by_app("kotoba_in.png"));
        assert!(!uploaded_by_app("my_photo.png"));
        assert!(!uploaded_by_app("example.png"));
        assert!(!uploaded_by_app("3f2b8c1e.png"));
    }

    #[test]
    fn deletes_only_inside_its_folders() {
        let dir = temp("delete");
        let ours = dir.join("generated_images");
        let input = dir.join("input");
        let elsewhere = dir.join("elsewhere");
        for d in [&ours, &input, &elsewhere] {
            std::fs::create_dir_all(d).unwrap();
        }
        let keep_outside = elsewhere.join("x.png");
        let keep_player = input.join("my_photo.png");
        let upload = input.join("3f2b8c1e-2d4a-4b7e-9c1a-0e5f6a7b8c9d.png");
        let render = ours.join("a.png");
        for f in [&keep_outside, &keep_player, &upload, &render] {
            std::fs::write(f, b"1234").unwrap();
        }
        let sneaky = ours.join("..").join("elsewhere").join("x.png");
        let paths: Vec<String> = [&keep_outside, &keep_player, &upload, &render, &sneaky].iter().map(|p| p.to_string_lossy().into_owned()).collect();
        let freed = delete(&paths, &[ours.clone()], Some(&input));
        assert_eq!(freed, Freed { files: 2, bytes: 8 });
        assert!(keep_outside.exists(), "outside the app's folders");
        assert!(keep_player.exists(), "the player's own file in ComfyUI's input");
        assert!(!upload.exists() && !render.exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
