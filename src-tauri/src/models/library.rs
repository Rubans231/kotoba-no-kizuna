//! Models on this computer: whatever is in a models folder, and wherever the
//! player points to.

use crate::engines::Engine;
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FoundModel {
    pub path: PathBuf,
    /// The file name without its extension.
    pub name: String,
    pub engine: Engine,
    pub size_mb: u64,
}

/// How deep to look below a folder: models/<engine>/<publisher>/<file> is as deep as it gets.
const DEPTH: usize = 3;

/// The folders that are always searched, existing or not.
pub fn model_dirs(data_dir: &Path) -> Vec<PathBuf> {
    let mut dirs = vec![data_dir.join("models")];
    // Next to the program, for a copy carried around on a drive.
    if let Some(dir) = std::env::current_exe().ok().and_then(|exe| exe.parent().map(|dir| dir.join("models"))) {
        dirs.push(dir);
    }
    if cfg!(debug_assertions) {
        dirs.push(Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("models"));
    }
    dirs
}

/// Which engine runs a file, by its name. None for what isn't a model of its own.
pub fn engine_of(file: &Path) -> Option<Engine> {
    let name = file.file_name()?.to_string_lossy().to_lowercase();
    let extension = file.extension()?.to_string_lossy().to_lowercase();
    let hearing = ["whisper", "asr", "transcribe", "parakeet", "reazonspeech"].iter().any(|kind| name.contains(kind))
        || (extension == "bin" && name.starts_with("ggml-"));
    // Projectors for images or sound belong to another model.
    if name.contains("mmproj") || name.contains("vad") || !matches!(extension.as_str(), "gguf" | "bin") {
        return None;
    }
    // Only the first part of a split model.
    if name.contains("-of-") && !name.contains("-00001-of-") {
        return None;
    }
    if name.contains("tts") {
        Some(Engine::Voice)
    } else if hearing {
        Some(Engine::Hearing)
    } else if extension == "gguf" {
        Some(Engine::Llm)
    } else {
        None
    }
}

/// The projector (`mmproj`) that lets `model` see images or hear sound: one in
/// its folder. With several, the one whose name shares the most with the
/// model's; None if there is none or the choice is not clear.
pub fn projector_for(model: &Path) -> Option<PathBuf> {
    let model_name = model.file_stem()?.to_string_lossy().to_lowercase();
    let mut found: Vec<PathBuf> = std::fs::read_dir(model.parent()?)
        .ok()?
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            let name = path.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
            name.contains("mmproj") && name.ends_with(".gguf")
        })
        .collect();
    found.sort();
    if found.len() <= 1 {
        return found.pop();
    }
    // Words of the model's name, such as "gemma", "4", "e4b".
    let words: Vec<&str> = model_name.split(|c: char| !c.is_alphanumeric()).filter(|w| w.len() > 1).collect();
    let score = |path: &PathBuf| {
        let name = path.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
        words.iter().filter(|w| name.contains(**w)).count()
    };
    let best = found.iter().map(score).max()?;
    let mut top = found.into_iter().filter(|p| score(p) == best);
    let first = top.next();
    if top.next().is_some() { None } else { first }
}

/// The models in `dirs`, and `dirs` themselves if they are model files.
pub fn find(dirs: &[PathBuf]) -> Vec<FoundModel> {
    let mut found = Vec::new();
    for dir in dirs {
        collect(dir, DEPTH, &mut found);
    }
    let mut seen = std::collections::HashSet::new();
    found.retain(|model| seen.insert(model.path.canonicalize().unwrap_or_else(|_| model.path.clone())));
    found.sort_by(|a, b| (a.engine as u8, &a.name).cmp(&(b.engine as u8, &b.name)));
    found
}

fn collect(path: &Path, depth: usize, found: &mut Vec<FoundModel>) {
    if path.is_file() {
        // Still being downloaded.
        let partial = path.extension().is_some_and(|e| e == "part");
        if let (Some(engine), false) = (engine_of(path), partial) {
            let name = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            let size_mb = path.metadata().map(|m| m.len() / 1_048_576).unwrap_or(0);
            found.push(FoundModel { path: path.to_path_buf(), name, engine, size_mb });
        }
        return;
    }
    let Ok(entries) = std::fs::read_dir(path) else { return };
    if depth == 0 {
        return;
    }
    for entry in entries.flatten() {
        collect(&entry.path(), depth - 1, found);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tells_models_apart_by_name() {
        let engine = |name: &str| engine_of(Path::new(name));
        assert_eq!(engine("gemma-4-E4B-it-Q4_0.gguf"), Some(Engine::Llm));
        assert_eq!(engine("Qwen3-TTS-12Hz-1.7B-CustomVoice-Q6_K.gguf"), Some(Engine::Voice));
        assert_eq!(engine("ggml-large-v3-turbo-q5_0.bin"), Some(Engine::Hearing));
        assert_eq!(engine("Qwen3-ASR-0.6B-Q8_0.gguf"), Some(Engine::Hearing));
        assert_eq!(engine("cohere-transcribe-2.1B-v2.0-Q4_K.gguf"), Some(Engine::Hearing));
        assert_eq!(engine("mmproj-gemma-4-E4B-f16.gguf"), None);
        assert_eq!(engine("ggml-silero-v5.1.2-vad.bin"), None);
        assert_eq!(engine("big-model-00002-of-00003.gguf"), None);
        assert_eq!(engine("big-model-00001-of-00003.gguf"), Some(Engine::Llm));
        assert_eq!(engine("notes.txt"), None);
    }

    #[test]
    fn finds_models_in_folders_once() {
        let dir = std::env::temp_dir().join(format!("kotoba-models-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(dir.join("llm/someone")).unwrap();
        for file in ["llm/someone/chat.gguf", "voice-tts.gguf", "half.gguf.part", "readme.md"] {
            std::fs::write(dir.join(file), b"GGUF").unwrap();
        }
        let found = find(&[dir.clone(), dir.join("llm"), dir.join("voice-tts.gguf")]);
        let names: Vec<_> = found.iter().map(|m| (m.name.as_str(), m.engine)).collect();
        assert_eq!(names, [("chat", Engine::Llm), ("voice-tts", Engine::Voice)]);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn finds_the_projector_next_to_a_model() {
        let dir = std::env::temp_dir().join(format!("kotoba-mmproj-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        for file in ["gemma-4-E4B-it-Q4_0.gguf", "mmproj-gemma-4-E4B-f16.gguf", "qwen-7b.gguf"] {
            std::fs::write(dir.join(file), b"GGUF").unwrap();
        }
        assert_eq!(projector_for(&dir.join("gemma-4-E4B-it-Q4_0.gguf")), Some(dir.join("mmproj-gemma-4-E4B-f16.gguf")));
        // A second one that fits another model: the name decides.
        std::fs::write(dir.join("mmproj-qwen-7b-f16.gguf"), b"GGUF").unwrap();
        assert_eq!(projector_for(&dir.join("qwen-7b.gguf")), Some(dir.join("mmproj-qwen-7b-f16.gguf")));
        assert_eq!(projector_for(&dir.join("gemma-4-E4B-it-Q4_0.gguf")), Some(dir.join("mmproj-gemma-4-E4B-f16.gguf")));
        std::fs::remove_dir_all(dir).unwrap();
        assert_eq!(projector_for(Path::new("/nonexistent/model.gguf")), None);
    }
}
