//! Engines that come with the app, in the complete edition: under engines/ in
//! its resources, one folder per program with the libraries it needs.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

struct Dirs {
    resources: PathBuf,
    data: PathBuf,
}

static DIRS: OnceLock<Dirs> = OnceLock::new();

/// Call once at startup.
pub fn set_dirs(resources: &Path, data: &Path) {
    let _ = DIRS.set(Dirs { resources: resources.to_path_buf(), data: data.to_path_buf() });
}

fn executable_name(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}

/// `engines/<folder>/<name>` from the app's resources, ready to run. None in
/// the lean edition, and in development unless it was fetched there.
pub fn program(folder: &str, name: &str) -> Option<PathBuf> {
    let dirs = DIRS.get()?;
    let file = executable_name(name);
    let shipped = dirs.resources.join("engines").join(folder);
    // Where scripts/fetch-engines.py puts them, for `pnpm tauri dev`.
    let development = cfg!(debug_assertions).then(|| Path::new(env!("CARGO_MANIFEST_DIR")).join("engines").join(folder));
    let source = std::iter::once(shipped).chain(development).find(|dir| dir.join(&file).is_file())?;
    if is_executable(&source.join(&file)) {
        return Some(source.join(file));
    }
    // Package formats that drop the permission: a copy that has it.
    let copy = dirs.data.join("engines").join("bundled").join(folder);
    if !is_executable(&copy.join(&file)) || is_older(&copy.join(&file), &source.join(&file)) {
        copy_dir(&source, &copy).ok()?;
        make_executable(&copy.join(&file)).ok()?;
    }
    Some(copy.join(file))
}

fn is_older(copy: &Path, source: &Path) -> bool {
    let modified = |path: &Path| path.metadata().and_then(|m| m.modified()).ok();
    modified(copy) < modified(source)
}

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

#[cfg(unix)]
fn is_executable(file: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    file.metadata().is_ok_and(|m| m.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn is_executable(file: &Path) -> bool {
    file.is_file()
}

#[cfg(unix)]
fn make_executable(file: &Path) -> std::io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(file, std::fs::Permissions::from_mode(0o755))
}

#[cfg(not(unix))]
fn make_executable(_: &Path) -> std::io::Result<()> {
    Ok(())
}
