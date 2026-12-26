//! Installs ComfyUI for the app, in its data folder, when the player asks.
//!
//! uv (shipped with the complete edition) makes a Python of its own, so the
//! computer's Python is neither needed nor touched. Then setup_comfyui.py,
//! the same script as for a manual setup, adds ComfyUI, the nodes and the
//! models. The engine spec finds the result where this puts it.

use super::bundled;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Mutex;
use tokio::io::{AsyncBufReadExt, BufReader};

const PYTHON: &str = "3.12";
const COMFY_CLI: &str = "comfy-cli==1.32.0";

/// Where the app's own ComfyUI lives.
pub fn comfyui_root(data_dir: &Path) -> PathBuf {
    data_dir.join("engines").join("ComfyUI")
}

/// Next to it, where the engine spec looks for a Python.
fn environment(data_dir: &Path) -> PathBuf {
    data_dir.join("engines").join("comfy-env")
}

/// What setup_comfyui.py calls the graphics card, from its name.
pub fn gpu_kind(name: &str, unified: bool) -> &'static str {
    let name = name.to_lowercase();
    if unified {
        "m-series"
    } else if ["nvidia", "geforce", "rtx", "quadro"].iter().any(|n| name.contains(n)) {
        "nvidia"
    } else if ["amd", "radeon"].iter().any(|n| name.contains(n)) {
        "amd"
    } else {
        "cpu"
    }
}

/// The one installation running, to stop it.
static RUNNING: Mutex<Option<u32>> = Mutex::new(None);

pub fn cancel() {
    if let Some(pid) = RUNNING.lock().unwrap_or_else(|e| e.into_inner()).take() {
        #[cfg(unix)]
        // SAFETY: a plain system call; the group is the installer's own (process_group(0) below).
        unsafe {
            libc::killpg(pid as i32, libc::SIGTERM);
        }
        #[cfg(windows)]
        let _ = std::process::Command::new("taskkill").args(["/T", "/F", "/PID", &pid.to_string()]).status();
    }
}

/// Runs each step, passing on every line it prints. Takes a long time: it
/// downloads about 15 GB. Safe to run again; it continues where it stopped.
pub async fn install_comfyui(data_dir: &Path, scripts_dir: &Path, gpu: &str, on_line: impl Fn(String)) -> Result<(), String> {
    let uv = bundled::program("uv", "uv").unwrap_or_else(|| "uv".into());
    let env = environment(data_dir);
    let bin = env.join(if cfg!(windows) { "Scripts" } else { "bin" });
    let python = bin.join(if cfg!(windows) { "python.exe" } else { "python" });
    // uv keeps the Python it downloads in the app's folder, too.
    let uv_env = [("UV_PYTHON_INSTALL_DIR", data_dir.join("engines").join("python")), ("UV_CACHE_DIR", data_dir.join("engines").join("uv-cache"))];
    let path = std::env::join_paths(std::iter::once(bin.clone()).chain(super::child_env::var("PATH").iter().flat_map(std::env::split_paths)))
        .map_err(|e| e.to_string())?;

    let (setup_script, root) = (scripts_dir.join("setup_comfyui.py"), comfyui_root(data_dir));
    let comfy = bin.join(if cfg!(windows) { "comfy.exe" } else { "comfy" });
    let steps: Vec<(&Path, Vec<&str>)> = vec![
        (&uv, vec!["venv", "--seed", "--allow-existing", "--python", PYTHON, text(&env)?]),
        (&uv, vec!["pip", "install", "--python", text(&python)?, COMFY_CLI]),
        (&comfy, vec!["--skip-prompt", "tracking", "disable"]),
        (&python, vec![text(&setup_script)?, "--workspace", text(&root)?, "--gpu", gpu]),
    ];
    for (program, args) in steps {
        on_line(format!("$ {} {}", program.file_name().map(|n| n.to_string_lossy()).unwrap_or_default(), args.join(" ")));
        let mut command = tokio::process::Command::new(program);
        super::child_env::clean(command.as_std_mut());
        command.args(&args).envs(uv_env.iter().cloned()).env("PATH", &path).env("PYTHONUNBUFFERED", "1");
        command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
        #[cfg(unix)]
        command.process_group(0);
        #[cfg(windows)]
        command.creation_flags(0x0800_0000);
        run(command, program, &on_line).await?;
    }
    Ok(())
}

fn text(path: &Path) -> Result<&str, String> {
    path.to_str().ok_or_else(|| format!("ComfyUI's tools can't take the folder {}.", path.display()))
}

async fn run(mut command: tokio::process::Command, program: &Path, on_line: &impl Fn(String)) -> Result<(), String> {
    let mut child = command.spawn().map_err(|e| format!("Couldn't start {}: {e}", program.display()))?;
    *RUNNING.lock().unwrap_or_else(|e| e.into_inner()) = child.id();
    let mut out = BufReader::new(child.stdout.take().expect("piped")).lines();
    let mut err = BufReader::new(child.stderr.take().expect("piped")).lines();
    let (mut out_open, mut err_open) = (true, true);
    let mut last = Vec::new();
    while out_open || err_open {
        let line = tokio::select! {
            line = out.next_line(), if out_open => line.unwrap_or(None).or_else(|| { out_open = false; None }),
            line = err.next_line(), if err_open => line.unwrap_or(None).or_else(|| { err_open = false; None }),
        };
        if let Some(line) = line {
            last.push(line.clone());
            if last.len() > 5 {
                last.remove(0);
            }
            on_line(line);
        }
    }
    let status = child.wait().await.map_err(|e| e.to_string())?;
    let cancelled = RUNNING.lock().unwrap_or_else(|e| e.into_inner()).take().is_none();
    if cancelled {
        return Err("Cancelled. Start again to continue where it stopped.".into());
    }
    if !status.success() {
        return Err(format!("{} failed ({status}):\n{}", program.display(), last.join("\n")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_the_card_as_the_setup_script_does() {
        assert_eq!(gpu_kind("NVIDIA GeForce RTX 4070 Ti", false), "nvidia");
        assert_eq!(gpu_kind("AMD Radeon RX 7800 XT (RADV NAVI32)", false), "amd");
        assert_eq!(gpu_kind("Apple M2 Pro", true), "m-series");
        assert_eq!(gpu_kind("Intel(R) Arc(tm) A770", false), "cpu");
    }
}
