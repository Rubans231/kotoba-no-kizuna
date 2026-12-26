//! A ComfyUI whose code is newer than the Python packages in its venv.
//!
//! The app runs a ComfyUI it finds (~/comfy/ComfyUI, COMFYUI_ROOT) with the
//! Python next to it, and never updates either. When ComfyUI's code is updated
//! without its packages (git pull, ComfyUI-Manager, `comfy update`), it stops
//! at once: "ModuleNotFoundError: No module named 'comfy_aimdo'". The repair
//! installs what ComfyUI's requirements.txt (and its custom nodes') lists that
//! the venv doesn't have, into that venv only, with uv (or its pip), as the
//! installer does. Packages that are there are left as they are; new ones get
//! the tested version (tested-versions.json) when it fits, else what ComfyUI
//! asks for. Never into a Python that isn't a venv (or conda environment).

use super::child_env;
use std::collections::HashSet;
use std::ffi::OsString;
use std::fs::File;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;

/// What the frontend recognizes to offer the repair (src/lib/recover.ts).
pub const UPDATED_WITHOUT_PACKAGES: &str = "ComfyUI was updated but its Python packages weren't";

/// Pinned by the installer only on NVIDIA (setup_comfyui.py): never changed here.
const GPU_PACKAGES: [&str; 4] = ["torch", "torchvision", "torchaudio", "triton"];
const GPU_PREFIXES: [&str; 2] = ["nvidia-", "cuda-"];
/// The installer's own tools.
const NOT_PINNED: [&str; 4] = ["pip", "setuptools", "uv", "comfy-cli"];

/// Why ComfyUI stopped, when a module is missing.
#[derive(Debug, PartialEq)]
pub struct Diagnosis {
    /// As Python said it: comfy_aimdo.
    pub module: String,
    pub python: PathBuf,
    pub root: PathBuf,
    /// The venv `python` belongs to; None if it isn't one, and then nothing is installed.
    pub venv: Option<PathBuf>,
    /// Lines of ComfyUI's requirements.txt the venv doesn't have.
    pub missing: Vec<String>,
    /// Of its custom nodes' requirements.
    pub missing_for_nodes: Vec<String>,
}

/// What to do about it.
#[derive(Debug, PartialEq)]
pub enum Step {
    Repair,
    /// Tell the player; the message says whether the repair can be asked for.
    Tell(String),
}

impl Diagnosis {
    /// Whether the repair would install something, and where it may.
    pub fn can_repair(&self) -> bool {
        self.venv.is_some() && !(self.missing.is_empty() && self.missing_for_nodes.is_empty())
    }

    /// Repaired by itself only when the player allows it (setting autoFix), and only once.
    pub fn next_step(&self, auto_fix: bool) -> Step {
        if self.can_repair() && auto_fix {
            Step::Repair
        } else {
            Step::Tell(self.explain())
        }
    }

    /// What is wrong, and what the repair would install.
    pub fn explain(&self) -> String {
        let requirements = self.root.join("requirements.txt");
        let by_hand = format!("`{} -m pip install -r {}`", self.python.display(), requirements.display());
        let Some(venv) = self.venv.as_ref() else {
            return format!(
                // Not the words the repair's button goes with: it wouldn't install anything here.
                "ComfyUI needs Python packages it doesn't have: {} is missing. {} isn't in a venv, so the app won't install into it; run {by_hand} yourself.",
                self.module,
                self.python.display()
            );
        };
        if !self.can_repair() {
            return format!(
                "ComfyUI needs the Python module {}, which {} doesn't have, though it has everything ComfyUI's requirements.txt lists. \
                 Install the package with that module into it, or update ComfyUI.",
                self.module,
                venv.display()
            );
        }
        let mut what = Vec::new();
        if !self.missing.is_empty() {
            what.push(format!("for ComfyUI: {}", self.missing.join(", ")));
        }
        if !self.missing_for_nodes.is_empty() {
            what.push(format!("for its custom nodes: {}", self.missing_for_nodes.join(", ")));
        }
        format!(
            "{UPDATED_WITHOUT_PACKAGES}: {} is missing. Repair ComfyUI installs into {} what it lacks, {}. \
             Packages it has are kept; or run {by_hand} yourself.",
            self.module,
            venv.display(),
            what.join("; ")
        )
    }
}

/// The module Python couldn't import, from a log: the last one, as the last is what stopped it.
pub fn missing_module(log: &str) -> Option<String> {
    let sign = "ModuleNotFoundError: No module named '";
    let start = log.rfind(sign)? + sign.len();
    let name = log[start..].split('\'').next()?;
    Some(name.to_string()).filter(|n| !n.is_empty())
}

/// A package's name as pip compares them (PEP 503): comfy_aimdo, Comfy.Aimdo -> comfy-aimdo.
pub fn normalize(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    for c in name.trim().chars() {
        let c = if matches!(c, '_' | '.') { '-' } else { c.to_ascii_lowercase() };
        if c != '-' || !out.ends_with('-') {
            out.push(c);
        }
    }
    out
}

/// The package a requirements.txt line asks for. None for options (-r, --index-url),
/// URLs and paths, and for lines with an environment marker, which only pip can evaluate.
pub fn requirement_name(line: &str) -> Option<String> {
    let line = line.split(" #").next()?.trim();
    if line.is_empty() || line.starts_with(['#', '-', '.', '/']) || line.contains("://") || line.contains(';') {
        return None;
    }
    let end = line.find(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))).unwrap_or(line.len());
    Some(normalize(&line[..end])).filter(|n| !n.is_empty())
}

/// The lines of a requirements.txt whose package isn't installed.
pub fn missing_requirements(requirements: &str, installed: &HashSet<String>) -> Vec<String> {
    let mut missing = Vec::new();
    for line in requirements.lines() {
        if let Some(name) = requirement_name(line) {
            let line = line.split(" #").next().unwrap_or(line).trim().to_string();
            if !installed.contains(&name) && !missing.contains(&line) {
                missing.push(line);
            }
        }
    }
    missing
}

/// The tested versions (tested-versions.json's `pips`) of packages that aren't
/// installed, as constraints. Installed ones, the graphics card's and the tools
/// are never pinned: the repair must not change what works.
pub fn pins(tested: &str, installed: &HashSet<String>) -> Vec<String> {
    let Ok(tested) = serde_json::from_str::<serde_json::Value>(tested) else { return vec![] };
    let Some(pips) = tested.get("pips").and_then(|p| p.as_object()) else { return vec![] };
    let mut pins = Vec::new();
    for spec in pips.keys() {
        let Some((name, version)) = spec.split_once("==") else { continue };
        let name = normalize(name);
        let gpu = GPU_PACKAGES.contains(&name.as_str()) || GPU_PREFIXES.iter().any(|p| name.starts_with(p));
        if version.is_empty() || spec.contains([' ', '@', '/', ';']) || gpu || NOT_PINNED.contains(&name.as_str()) || installed.contains(&name) {
            continue;
        }
        pins.push(spec.trim().to_string());
    }
    pins
}

/// The venv (or conda environment) a Python belongs to, if it is in one.
pub fn environment(python: &Path) -> Option<PathBuf> {
    // <env>/bin/python, <env>\Scripts\python.exe; conda on Windows: <env>\python.exe.
    let bin = python.parent()?;
    [bin.parent(), Some(bin)].into_iter().flatten().find(|env| env.join("pyvenv.cfg").is_file() || env.join("conda-meta").is_dir()).map(Path::to_path_buf)
}

/// The packages installed in an environment, by their normalized names.
pub fn installed_packages(env: &Path) -> HashSet<String> {
    let mut site_packages = vec![env.join("Lib").join("site-packages")];
    for lib in ["lib", "lib64"] {
        let pythons = std::fs::read_dir(env.join(lib)).into_iter().flatten().flatten();
        site_packages.extend(pythons.filter(|p| p.file_name().to_string_lossy().starts_with("python")).map(|p| p.path().join("site-packages")));
    }
    let mut installed = HashSet::new();
    for dir in site_packages {
        for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            let file = entry.file_name().to_string_lossy().into_owned();
            let Some(stem) = file.strip_suffix(".dist-info").or_else(|| file.strip_suffix(".egg-info")) else { continue };
            // name-version.dist-info: the name has no '-' (it is written with '_').
            installed.insert(normalize(stem.split('-').next().unwrap_or(stem)));
        }
    }
    installed
}

/// The custom nodes' requirements the environment doesn't have. Disabled nodes don't count.
fn missing_for_nodes(root: &Path, installed: &HashSet<String>) -> Vec<String> {
    let mut nodes: Vec<PathBuf> = std::fs::read_dir(root.join("custom_nodes")).into_iter().flatten().flatten().map(|e| e.path()).collect();
    nodes.sort();
    let mut missing: Vec<String> = Vec::new();
    for node in nodes.iter().filter(|n| n.is_dir()) {
        let name = node.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        if name.starts_with('.') || name.starts_with("__") || name.ends_with(".disabled") {
            continue;
        }
        let text = std::fs::read_to_string(node.join("requirements.txt")).unwrap_or_default();
        for line in missing_requirements(&text, installed) {
            if !missing.contains(&line) {
                missing.push(line);
            }
        }
    }
    missing
}

/// Why ComfyUI (started with `python` in `root`) stopped, if it is a missing module.
pub fn diagnose(python: &Path, root: &Path, log: &Path) -> Option<Diagnosis> {
    let module = missing_module(&String::from_utf8_lossy(&std::fs::read(log).ok()?))?;
    // Python can't find its own files: not a package's doing (advice() in mod.rs).
    if module == "encodings" {
        return None;
    }
    let requirements = std::fs::read_to_string(root.join("requirements.txt")).ok()?;
    let venv = environment(python);
    let installed = venv.as_deref().map(installed_packages).unwrap_or_default();
    let (missing, missing_for_nodes) = match venv {
        Some(_) => (missing_requirements(&requirements, &installed), missing_for_nodes(root, &installed)),
        None => (vec![], vec![]),
    };
    Some(Diagnosis { module, python: python.to_path_buf(), root: root.to_path_buf(), venv, missing, missing_for_nodes })
}

/// One repair at a time: from the button and from a start at once, say.
static REPAIRING: Mutex<()> = Mutex::new(());

/// Installs what ComfyUI and its nodes need that the venv lacks. Takes a while
/// (blocking). Everything it runs goes to `log`. Returns what it couldn't do
/// for the custom nodes, which doesn't keep ComfyUI from starting.
pub fn repair(python: &Path, root: &Path, tested: Option<&Path>, log: &Path) -> Result<Option<String>, String> {
    let _one = REPAIRING.lock().unwrap_or_else(|e| e.into_inner());
    let venv = environment(python).ok_or_else(|| format!("{} isn't in a venv; the app only installs into one.", python.display()))?;
    let installed = installed_packages(&venv);
    let pins = tested.and_then(|t| std::fs::read_to_string(t).ok()).map(|t| pins(&t, &installed)).unwrap_or_default();
    let constraints = std::env::temp_dir().join(format!("kotoba-comfyui-constraints-{}.txt", uuid::Uuid::new_v4()));
    std::fs::write(&constraints, pins.join("\n") + "\n").map_err(|e| format!("Couldn't write {}: {e}", constraints.display()))?;
    if let Some(dir) = log.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let _ = File::create(log);
    let requirements = root.join("requirements.txt");
    let result = (|| {
        install(python, &[OsString::from("-r"), requirements.into()], &constraints, !pins.is_empty(), log)?;
        let nodes = missing_for_nodes(root, &installed_packages(&venv));
        if nodes.is_empty() {
            return Ok(None);
        }
        let lines: Vec<OsString> = nodes.iter().map(OsString::from).collect();
        Ok(install(python, &lines, &constraints, !pins.is_empty(), log).err().map(|e| format!("The custom nodes' packages ({}) weren't installed: {e}", nodes.join(", "))))
    })();
    let _ = std::fs::remove_file(&constraints);
    result
}

/// With the tested versions for what is new; if they don't fit what ComfyUI asks for now, without.
fn install(python: &Path, what: &[OsString], constraints: &Path, pinned: bool, log: &Path) -> Result<(), String> {
    if pinned && run(python, what, Some(constraints), log).is_ok() {
        return Ok(());
    }
    run(python, what, None, log)
}

/// uv, as the installer uses: the app's, else the computer's; else the venv's pip.
fn installer(python: &Path) -> Vec<OsString> {
    let on_path = || {
        let name = if cfg!(windows) { "uv.exe" } else { "uv" };
        child_env::var("PATH").iter().flat_map(std::env::split_paths).map(|dir| dir.join(name)).find(|uv| uv.is_file())
    };
    match super::bundled::program("uv", "uv").or_else(on_path) {
        Some(uv) => vec![uv.into(), "pip".into(), "install".into(), "--python".into(), python.into()],
        None => vec![python.into(), "-m".into(), "pip".into(), "install".into(), "--disable-pip-version-check".into()],
    }
}

fn run(python: &Path, what: &[OsString], constraints: Option<&Path>, log: &Path) -> Result<(), String> {
    let command_line = installer(python);
    let mut command = Command::new(&command_line[0]);
    child_env::clean(&mut command);
    command.args(&command_line[1..]).args(what);
    if let Some(constraints) = constraints {
        command.arg("--constraint").arg(constraints);
    }
    let out = File::options().append(true).create(true).open(log).map_err(|e| format!("Couldn't write {}: {e}", log.display()))?;
    let err = out.try_clone().map_err(|e| e.to_string())?;
    {
        use std::io::Write;
        let shown: Vec<String> = command_line.iter().chain(what).map(|a| a.to_string_lossy().into_owned()).collect();
        let _ = writeln!(&out, "$ {}{}", shown.join(" "), constraints.map(|c| format!(" --constraint {}", c.display())).unwrap_or_default());
    }
    command.stdin(Stdio::null()).stdout(out).stderr(err);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000);
    let status = command.status().map_err(|e| format!("Couldn't start {}: {e}", Path::new(&command_line[0]).display()))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("{} failed ({status}). {}", Path::new(&command_line[0]).display(), super::log_tail(&log.to_path_buf())))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LOG: &str = "Traceback (most recent call last):\n  File \"/home/robin/comfy/ComfyUI/main.py\", line 79, in <module>\n    import comfy_aimdo.control\nModuleNotFoundError: No module named 'comfy_aimdo'\n";

    fn set(names: &[&str]) -> HashSet<String> {
        names.iter().map(|n| n.to_string()).collect()
    }

    #[test]
    fn finds_the_missing_module_in_the_log() {
        assert_eq!(missing_module(LOG).as_deref(), Some("comfy_aimdo"));
        assert_eq!(missing_module("ModuleNotFoundError: No module named 'a'\nModuleNotFoundError: No module named 'b.c'\n").as_deref(), Some("b.c"));
        assert_eq!(missing_module("RuntimeError: CUDA error\n"), None);
        assert_eq!(missing_module("ModuleNotFoundError: No module named ''"), None);
    }

    #[test]
    fn reads_requirements_as_pip_does() {
        assert_eq!(requirement_name("comfy-aimdo>=0.2.0").as_deref(), Some("comfy-aimdo"));
        assert_eq!(requirement_name("Pillow").as_deref(), Some("pillow"));
        assert_eq!(requirement_name("pydantic~=2.0  # settings").as_deref(), Some("pydantic"));
        assert_eq!(requirement_name("SQLAlchemy[asyncio]>=2").as_deref(), Some("sqlalchemy"));
        assert_eq!(requirement_name("comfy_kitchen @ https://example.com/x.whl").as_deref(), None, "a URL");
        for skipped in ["", "#non essential dependencies:", "-r other.txt", "--extra-index-url https://x", "./local", "git+https://github.com/a/b", "triton; sys_platform == 'linux'"] {
            assert_eq!(requirement_name(skipped), None, "{skipped}");
        }
        assert_eq!(normalize("Comfy__Aimdo.x"), "comfy-aimdo-x");
    }

    #[test]
    fn lists_only_what_is_not_installed() {
        let requirements = "torch\ncomfy-aimdo>=0.2.0\nPillow\n\n#non essential dependencies:\nkornia>=0.7.1\nspandrel\n";
        let installed = set(&["torch", "pillow", "kornia"]);
        assert_eq!(missing_requirements(requirements, &installed), vec!["comfy-aimdo>=0.2.0", "spandrel"]);
    }

    #[test]
    fn pins_new_packages_to_the_tested_versions_and_nothing_else() {
        let tested = r#"{"comfyui": "6fe8a3", "pips": {"comfy-aimdo==0.6.2": "", "numpy==2.5.5": "", "torch==2.14.1+cu130": "", "nvidia-cublas==13.1.1.3": "",
            "uv==0.13.15": "", "thing @ https://x/y.whl": "", "spandrel==0.4.2": ""}}"#;
        assert_eq!(pins(tested, &set(&["numpy"])), vec!["comfy-aimdo==0.6.2", "spandrel==0.4.2"]);
        assert!(pins("not json", &set(&[])).is_empty());
    }

    /// A venv as uv makes it, with some packages.
    fn venv(dir: &Path, packages: &[&str]) -> PathBuf {
        let site = dir.join(".venv/lib/python3.12/site-packages");
        std::fs::create_dir_all(&site).unwrap();
        std::fs::create_dir_all(dir.join(".venv/bin")).unwrap();
        std::fs::write(dir.join(".venv/pyvenv.cfg"), "home = /usr/bin\n").unwrap();
        for package in packages {
            std::fs::create_dir_all(site.join(package)).unwrap();
        }
        dir.join(".venv/bin/python")
    }

    fn comfyui(dir: &Path) -> PathBuf {
        let root = dir.join("ComfyUI");
        std::fs::create_dir_all(root.join("custom_nodes/comfyui-kjnodes")).unwrap();
        std::fs::create_dir_all(root.join("custom_nodes/old-node.disabled")).unwrap();
        std::fs::write(root.join("requirements.txt"), "torch\ncomfy-aimdo>=0.2.0\nPillow\n").unwrap();
        std::fs::write(root.join("custom_nodes/comfyui-kjnodes/requirements.txt"), "pillow>=10.3.0\ncolor-matcher\n").unwrap();
        std::fs::write(root.join("custom_nodes/old-node.disabled/requirements.txt"), "something-old\n").unwrap();
        root
    }

    #[test]
    fn says_what_is_wrong_and_what_the_repair_installs() {
        let dir = std::env::temp_dir().join(format!("kotoba-repair-{}", uuid::Uuid::new_v4()));
        let python = venv(&dir, &["torch-2.14.1+cu130.dist-info", "pillow-13.0.0.dist-info", "Comfy_CLI-1.32.0.dist-info", "torch"]);
        assert_eq!(installed_packages(&dir.join(".venv")), set(&["torch", "pillow", "comfy-cli"]));
        let root = comfyui(&dir);
        let log = dir.join("comfyui.log");
        std::fs::write(&log, LOG).unwrap();

        let found = diagnose(&python, &root, &log).unwrap();
        assert_eq!(found.module, "comfy_aimdo");
        assert_eq!(found.venv.as_deref(), Some(dir.join(".venv").as_path()));
        assert_eq!(found.missing, vec!["comfy-aimdo>=0.2.0"]);
        assert_eq!(found.missing_for_nodes, vec!["color-matcher"], "not the disabled node's");
        let said = found.explain();
        assert!(said.starts_with("ComfyUI was updated but its Python packages weren't: comfy_aimdo is missing."), "{said}");
        assert!(said.contains("comfy-aimdo>=0.2.0") && said.contains("color-matcher") && said.contains(".venv"), "{said}");
        assert_eq!(found.next_step(true), Step::Repair);
        assert_eq!(found.next_step(false), Step::Tell(said));

        // Another failure: nothing to say here.
        std::fs::write(&log, "RuntimeError: no CUDA GPUs are available\n").unwrap();
        assert_eq!(diagnose(&python, &root, &log), None);
        // Python itself is broken, which no package fixes.
        std::fs::write(&log, "Fatal Python error: init_fs_encoding\nModuleNotFoundError: No module named 'encodings'\n").unwrap();
        assert_eq!(diagnose(&python, &root, &log), None);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn never_installs_outside_a_venv_or_for_nothing() {
        let dir = std::env::temp_dir().join(format!("kotoba-repair-{}", uuid::Uuid::new_v4()));
        let root = comfyui(&dir);
        let log = dir.join("comfyui.log");
        std::fs::write(&log, LOG).unwrap();
        // The computer's own Python.
        let found = diagnose(Path::new("/usr/bin/python3"), &root, &log).unwrap();
        assert!(!found.can_repair());
        let said = found.explain();
        assert!(said.contains("comfy_aimdo is missing") && said.contains("isn't in a venv") && said.contains("-m pip install -r"), "{said}");
        assert!(!said.contains(UPDATED_WITHOUT_PACKAGES), "no button for it");
        assert!(matches!(found.next_step(true), Step::Tell(_)));
        assert!(repair(Path::new("/usr/bin/python3"), &root, None, &log).is_err());

        // Everything listed is there: the repair wouldn't help.
        let python = venv(&dir, &["torch-2.dist-info", "comfy_aimdo-0.6.2.dist-info", "pillow-13.dist-info", "color_matcher-0.6.0.dist-info"]);
        let found = diagnose(&python, &root, &log).unwrap();
        assert!(!found.can_repair());
        assert!(!found.explain().contains(UPDATED_WITHOUT_PACKAGES), "no button for it");
        std::fs::remove_dir_all(dir).unwrap();
    }
}
