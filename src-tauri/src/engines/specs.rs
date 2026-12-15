//! How each engine is started on this computer, from the environment
//! (docs/configuration.md).

use super::{Engine, Spec};
use crate::ai;
use std::path::{Path, PathBuf};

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
        Err(format!("{} doesn't exist. Set {variable} to where it is.", path.display()))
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
        Engine::Llm => llm(log),
        Engine::Comfy => comfyui(log),
        Engine::Voice => voice(&voice_dir(data_dir), log),
        Engine::Hearing => hearing(log),
    }
}

fn llm(log: PathBuf) -> Result<Spec, String> {
    let port = local_port(&ai::client::base_url())?;
    let model = setting("LLAMA_SERVER_MODEL").ok_or("Set LLAMA_SERVER_MODEL to a model file (.gguf) so that the app can start llama-server.")?;
    let model = existing(model.into(), "LLAMA_SERVER_MODEL")?;
    let mut args = vec!["-m".into(), model.to_string_lossy().into_owned()];
    args.extend(["--host".into(), "127.0.0.1".into(), "--port".into(), port.to_string()]);
    // One conversation at a time, so that it gets the whole context.
    args.extend(words(&setting("LLAMA_SERVER_ARGS").unwrap_or_else(|| "--jinja -c 16384 -np 1".into())));
    Ok(Spec {
        program: setting("LLAMA_SERVER").unwrap_or_else(|| "llama-server".into()).into(),
        args,
        cpu_args: Some(words("--device none")),
        dir: None,
        // Not an argument, which every user of the computer could see.
        env: setting("LOCAL_LLM_API_KEY").map(|key| ("LLAMA_API_KEY".into(), key)).into_iter().collect(),
        memory_mb: size_mb(&model) + 1200,
        log,
    })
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
    })
}

fn voice(dir: &Path, log: PathBuf) -> Result<Spec, String> {
    let port = local_port(&ai::voice::base_url())?;
    let missing = |what: &Path| format!("{} doesn't exist. Run scripts/install-voice.sh to install the voices.", what.display());
    let program = setting("SPEECH_BIN").map(PathBuf::from).unwrap_or_else(|| dir.join(if cfg!(windows) { "speech.exe" } else { "speech" }));
    // A file rather than a model's name: for a name, the program would go online to fetch it.
    let model = setting("VOICE_MODEL").map(PathBuf::from).unwrap_or_else(|| dir.join(VOICE_MODEL));
    if let Some(path) = [&program, &model].into_iter().find(|path| !path.exists()) {
        return Err(missing(path));
    }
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
    })
}

fn hearing(log: PathBuf) -> Result<Spec, String> {
    let port = local_port(&ai::hearing::base_url())?;
    let model = setting("HEARING_MODEL").ok_or("Set HEARING_MODEL to a speech recognition model so that the app can start whisper-server.")?;
    let model = existing(model.into(), "HEARING_MODEL")?;
    let mut args = vec!["-m".into(), model.to_string_lossy().into_owned()];
    args.extend(["--host".into(), "127.0.0.1".into(), "--port".into(), port.to_string()]);
    // Its default is English; each request says otherwise if it knows.
    args.extend(words("-l auto --inference-path /v1/audio/transcriptions"));
    Ok(Spec {
        program: setting("HEARING_SERVER").unwrap_or_else(|| "whisper-server".into()).into(),
        args,
        cpu_args: Some(words("--no-gpu")),
        dir: None,
        env: vec![],
        memory_mb: size_mb(&model) + 300,
        log,
    })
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
