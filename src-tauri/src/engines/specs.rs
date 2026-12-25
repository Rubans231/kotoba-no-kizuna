//! How each engine is started on this computer, from the environment
//! (docs/configuration.md).

use super::{bundled, Config, Engine, Spec};
use crate::ai;
use crate::models::library;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::RwLock;

/// What the player chose in Settings, which wins over the environment.
#[derive(Default)]
struct Choice {
    models: HashMap<Engine, PathBuf>,
    folders: Vec<PathBuf>,
    context: Option<u32>,
}

static CHOICE: RwLock<Option<Choice>> = RwLock::new(None);

pub fn choose(config: &Config) {
    let choice = Choice { models: config.models.clone(), folders: config.model_folders.clone(), context: config.context };
    *CHOICE.write().unwrap_or_else(|e| e.into_inner()) = Some(choice);
}

fn with_choice<T>(read: impl FnOnce(&Choice) -> T) -> T {
    read(CHOICE.read().unwrap_or_else(|e| e.into_inner()).as_ref().unwrap_or(&Choice::default()))
}

/// Every folder models are looked for in.
pub fn model_folders(data_dir: &Path) -> Vec<PathBuf> {
    let mut folders = library::model_dirs(data_dir);
    folders.extend(with_choice(|choice| choice.folders.clone()));
    folders
}

/// The model an engine runs: the player's choice, then `variable`, then
/// `default` if it exists, then the largest one found in the model folders.
fn model(engine: Engine, variable: &str, default: Option<PathBuf>, data_dir: &Path) -> Result<PathBuf, String> {
    let chosen = with_choice(|choice| choice.models.get(&engine).cloned());
    if let Some(path) = chosen.or_else(|| setting(variable).map(PathBuf::from)) {
        return existing(path, variable);
    }
    default
        .filter(|path| path.exists())
        .or_else(|| library::find(&model_folders(data_dir)).into_iter().filter(|m| m.engine == engine).max_by_key(|m| m.size_mb).map(|m| m.path))
        .ok_or_else(|| {
            format!("There is no model for it yet. Choose or download one in Settings > Models, or put one in {}.", data_dir.join("models").display())
        })
}

fn setting(name: &str) -> Option<String> {
    std::env::var(name).ok().map(|value| value.trim().to_string()).filter(|value| !value.is_empty())
}

/// The port, if the address is this computer. The app can't start anything elsewhere.
fn local_port(address: &str) -> Result<u16, String> {
    let url = url::Url::parse(address).map_err(|e| format!("{address} isn't an address: {e}"))?;
    match url.host_str() {
        Some("localhost" | "127.0.0.1" | "[::1]") => {}
        _ => return Err(format!("{address} is on another computer.")),
    }
    url.port_or_known_default().ok_or_else(|| format!("{address} has no port."))
}

fn existing(path: PathBuf, variable: &str) -> Result<PathBuf, String> {
    if path.exists() {
        Ok(path)
    } else {
        Err(format!("{} doesn't exist. Choose another in Settings > Models, or set {variable}.", path.display()))
    }
}

fn words(text: &str) -> Vec<String> {
    text.split_whitespace().map(String::from).collect()
}

fn size_mb(file: &Path) -> u64 {
    std::fs::metadata(file).map(|m| m.len() / 1_000_000).unwrap_or(0)
}

pub fn voice_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("engines").join("speech")
}

const VOICE_MODEL: &str = "Qwen3-TTS-12Hz-1.7B-CustomVoice-Q6_K.gguf";
/// What scripts/install-voice.sh installs.
const HEARING_MODEL: &str = "cohere-transcribe-2.1B-v2.0-Q4_K.gguf";

/// Where an engine says whether it is ready, also if it runs elsewhere.
pub fn health_url(engine: Engine) -> String {
    let (address, path) = match engine {
        Engine::Llm => (ai::client::base_url(), "health"),
        Engine::Comfy => (ai::comfyui::base_url(), "system_stats"),
        Engine::Voice => (ai::voice::base_url(), "health"),
        Engine::Hearing => (ai::hearing::base_url(), "health"),
    };
    format!("{}/{path}", address.trim().trim_end_matches('/').trim_end_matches("/v1"))
}

pub fn spec(engine: Engine, data_dir: &Path) -> Result<Spec, String> {
    let log = data_dir.join("logs").join(match engine {
        Engine::Llm => "llama-server.log",
        Engine::Comfy => "comfyui.log",
        Engine::Voice => "voice.log",
        Engine::Hearing => "hearing.log",
    });
    match engine {
        Engine::Llm => llm(data_dir, log),
        Engine::Comfy => comfyui(log),
        Engine::Voice => voice(data_dir, log),
        Engine::Hearing => hearing(data_dir, log),
    }
}

fn llm(data_dir: &Path, log: PathBuf) -> Result<Spec, String> {
    let port = local_port(&ai::client::base_url())?;
    let model = model(Engine::Llm, "LLAMA_SERVER_MODEL", None, data_dir)?;
    let mut args = vec!["-m".into(), model.to_string_lossy().into_owned()];
    args.extend(["--host".into(), "127.0.0.1".into(), "--port".into(), port.to_string()]);
    // One conversation at a time, so that it gets the whole context.
    let context = with_choice(|choice| choice.context).unwrap_or(16_384);
    args.extend(words(&setting("LLAMA_SERVER_ARGS").unwrap_or_else(|| format!("--jinja -c {context} -np 1"))));
    // Lets the model see pictures and hear sound, if it has a projector.
    let projector = projector(&model, &args);
    if let Some(projector) = &projector {
        args.extend(["--mmproj".into(), projector.to_string_lossy().into_owned()]);
    }
    Ok(Spec {
        program: llama_server(),
        args,
        cpu_args: Some(words("--device none")),
        dir: None,
        // Not an argument, which every user of the computer could see.
        env: setting("LOCAL_LLM_API_KEY").map(|key| ("LLAMA_API_KEY".into(), key)).into_iter().collect(),
        memory_mb: size_mb(&model) + projector.map(|p| size_mb(&p)).unwrap_or(0) + 1200,
        log,
        // Read from the model file, so that it can be split between the card and the processor.
        layers: crate::models::gguf::block_count(&model),
    })
}

/// The one that came with the app, if any.
/// The projector for pictures and sound: LLAMA_SERVER_MMPROJ (`none` turns it off),
/// else the one next to the model. None if the arguments already name one.
fn projector(model: &Path, args: &[String]) -> Option<PathBuf> {
    if args.iter().any(|a| a == "--mmproj" || a == "-mm" || a == "--no-mmproj") {
        return None;
    }
    match setting("LLAMA_SERVER_MMPROJ") {
        Some(path) if path.eq_ignore_ascii_case("none") => None,
        Some(path) => Some(PathBuf::from(path)).filter(|p| p.exists()),
        None => library::projector_for(model),
    }
}

pub fn llama_server() -> PathBuf {
    setting("LLAMA_SERVER").map(PathBuf::from).or_else(|| bundled::program("llama", "llama-server")).unwrap_or_else(|| "llama-server".into())
}

fn comfyui(log: PathBuf) -> Result<Spec, String> {
    let port = local_port(&ai::comfyui::base_url())?;
    let root = setting("COMFYUI_ROOT").map(PathBuf::from).unwrap_or_else(ai::comfyui::default_comfyui_root);
    let root = existing(root, "COMFYUI_ROOT")?;
    let python = match setting("COMFYUI_PYTHON") {
        Some(path) => existing(path.into(), "COMFYUI_PYTHON")?,
        None => {
            let inside = if cfg!(windows) { "Scripts/python.exe" } else { "bin/python" };
            let around = root.parent().unwrap_or(&root);
            [root.join(".venv"), root.join("venv"), around.join("comfy-env"), around.join(".venv")]
                .into_iter()
                .map(|env| env.join(inside))
                .find(|path| path.exists())
                .ok_or("Set COMFYUI_PYTHON to the Python that ComfyUI runs with.")?
        }
    };
    let mut args = words("main.py --listen 127.0.0.1 --disable-auto-launch --port");
    args.push(port.to_string());
    args.extend(words(&setting("COMFYUI_ARGS").unwrap_or_default()));
    Ok(Spec {
        program: python,
        args,
        cpu_args: None,
        dir: Some(root),
        env: vec![],
        memory_mb: 7500,
        log,
        layers: None,
    })
}

/// speech.cpp, which both speaks and recognizes speech: the one that came
/// with the app, else the one scripts/install-voice.sh put in the data folder.
fn speech_program(data_dir: &Path) -> PathBuf {
    let installed = || voice_dir(data_dir).join(if cfg!(windows) { "speech.exe" } else { "speech" });
    setting("SPEECH_BIN").map(PathBuf::from).or_else(|| bundled::program("speech", "speech")).unwrap_or_else(installed)
}

/// `speech serve` with one model, which decides what the server does.
fn speech_server(program: PathBuf, model: PathBuf, port: u16, log: PathBuf) -> Result<Spec, String> {
    if !program.exists() {
        return Err(format!("{} doesn't exist. Install the complete edition, or run scripts/install-voice.sh.", program.display()));
    }
    // A file rather than a model's name: for a name, the program would go online to fetch it.
    let mut args = vec!["serve".into(), model.to_string_lossy().into_owned()];
    args.extend(["--host".into(), "127.0.0.1".into(), "--port".into(), port.to_string()]);
    Ok(Spec {
        program,
        args,
        cpu_args: Some(words("--device cpu")),
        dir: None,
        env: vec![("SPEECH_NO_UPDATE_CHECK".into(), "1".into())],
        memory_mb: size_mb(&model) + 400,
        log,
        layers: None,
    })
}

fn voice(data_dir: &Path, log: PathBuf) -> Result<Spec, String> {
    let model = model(Engine::Voice, "VOICE_MODEL", Some(voice_dir(data_dir).join(VOICE_MODEL)), data_dir)?;
    speech_server(speech_program(data_dir), model, local_port(&ai::voice::base_url())?, log)
}

/// A second speech.cpp, with a recognition model, so that each is started and
/// stopped on its own. Always on the processor: a sentence takes a fraction of
/// a second there, and the graphics card stays free for the models that need it.
fn hearing(data_dir: &Path, log: PathBuf) -> Result<Spec, String> {
    let model = model(Engine::Hearing, "HEARING_MODEL", Some(voice_dir(data_dir).join(HEARING_MODEL)), data_dir)?;
    let mut spec = speech_server(speech_program(data_dir), model, local_port(&ai::hearing::base_url())?, log)?;
    spec.args.extend(words("--device cpu"));
    spec.cpu_args = Some(vec![]);
    spec.memory_mb = 0;
    Ok(spec)
}

/// The graphics card's memory in MB: (total, free). None without NVIDIA's tools.
pub fn card_memory_mb() -> Option<(u64, u64)> {
    let mut command = std::process::Command::new("nvidia-smi");
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000);
    let output = command.args(["--query-gpu=memory.total,memory.free", "--format=csv,noheader,nounits"]).output().ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    let mut numbers = text.lines().next()?.split(',').map(|n| n.trim().parse::<u64>().ok());
    Some((numbers.next()??, numbers.next()??))
}

/// Free memory of the graphics card in MB. None without NVIDIA's tools.
pub fn free_memory_mb() -> Option<u64> {
    let mut command = std::process::Command::new("nvidia-smi");
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000);
    let output = command.args(["--query-gpu=memory.free", "--format=csv,noheader,nounits"]).output().ok()?;
    String::from_utf8_lossy(&output.stdout).lines().next()?.trim().parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_starts_engines_on_this_computer() {
        assert_eq!(local_port("http://localhost:8080"), Ok(8080));
        assert_eq!(local_port("http://127.0.0.1:8188/"), Ok(8188));
        assert!(local_port("http://192.168.0.5:8080").is_err());
        assert!(local_port("localhost").is_err());
    }
}
