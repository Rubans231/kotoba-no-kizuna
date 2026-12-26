//! The environment of the programs the app starts: its own, without what
//! only the app should see.
//!
//! Started from the AppImage, the app gets variables pointing into it: the
//! AppRun sets PYTHONHOME to $APPDIR/usr/ and puts $APPDIR's folders in front of
//! PATH, LD_LIBRARY_PATH, PYTHONPATH and others. A Python of the computer's,
//! such as ComfyUI's, then looks for its own files in the AppImage and stops
//! at once: "No module named 'encodings'". So every variable loses what is in
//! $APPDIR (nothing left: the variable goes), and PYTHONHOME goes anyway:
//! a venv's Python finds its own.

use std::ffi::{OsStr, OsString};
use std::path::Path;

/// Whatever sets it, a venv's Python stops with it.
const ALWAYS_REMOVED: [&str; 1] = ["PYTHONHOME"];

/// For a program the app starts that may be, or start, a Python.
pub fn clean(command: &mut std::process::Command) {
    for (name, value) in changes(std::env::vars_os(), std::env::var_os("APPDIR").as_deref()) {
        match value {
            Some(value) => command.env(name, value),
            None => command.env_remove(name),
        };
    }
}

/// A variable as the programs the app starts get it.
pub fn var(name: &str) -> Option<OsString> {
    let value = std::env::var_os(name)?;
    match changes([(name.into(), value.clone())], std::env::var_os("APPDIR").as_deref()).pop() {
        Some((_, changed)) => changed,
        None => Some(value),
    }
}

/// What to change: a new value, or None to remove it. Only what changes.
fn changes(vars: impl IntoIterator<Item = (OsString, OsString)>, appdir: Option<&OsStr>) -> Vec<(OsString, Option<OsString>)> {
    // Only a real folder: an empty or relative APPDIR would match too much.
    let appdir = appdir.map(Path::new).filter(|dir| dir.is_absolute() && dir.parent().is_some());
    let mut changes = Vec::new();
    for (name, value) in vars {
        if ALWAYS_REMOVED.iter().any(|removed| name == *removed) {
            changes.push((name, None));
            continue;
        }
        // APPDIR itself stays: it says where the app is, and points nowhere else.
        let Some(appdir) = appdir.filter(|_| name != "APPDIR") else { continue };
        if let Some(kept) = without(&value, appdir) {
            changes.push((name, kept.filter(|kept| !kept.is_empty())));
        }
    }
    changes
}

/// The value without its folders in `appdir`, if it has any.
fn without(value: &OsStr, appdir: &Path) -> Option<Option<OsString>> {
    let bytes = value.as_encoded_bytes();
    let parts: Vec<&[u8]> = bytes.split(|&b| b == b':').collect();
    // SAFETY: split at an ASCII character, so each part is valid as it was.
    let inside = |part: &&[u8]| !part.is_empty() && Path::new(unsafe { OsStr::from_encoded_bytes_unchecked(part) }).starts_with(appdir);
    if !parts.iter().any(inside) {
        return None;
    }
    // An empty entry means the current folder; the AppRun adds one when the variable was empty, so it goes too.
    let kept: Vec<&[u8]> = parts.into_iter().filter(|part| !part.is_empty() && !inside(part)).collect();
    // SAFETY: valid parts joined with an ASCII character.
    Some(Some(unsafe { OsString::from_encoded_bytes_unchecked(kept.join(&b':')) }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vars(pairs: &[(&str, &str)]) -> Vec<(OsString, OsString)> {
        pairs.iter().map(|(name, value)| (name.into(), value.into())).collect()
    }

    fn change(name: &str, value: Option<&str>) -> (OsString, Option<OsString>) {
        (name.into(), value.map(OsString::from))
    }

    const APPDIR: &str = "/tmp/.mount_kotobaAbC123";

    #[test]
    fn takes_out_what_the_appimage_added() {
        // What AppImageKit's AppRun sets, with the computer's own values behind.
        let found = changes(
            vars(&[
                ("APPDIR", APPDIR),
                ("PYTHONHOME", "/tmp/.mount_kotobaAbC123/usr/"),
                ("PYTHONPATH", "/tmp/.mount_kotobaAbC123/usr/share/pyshared/:"),
                ("PATH", "/tmp/.mount_kotobaAbC123/usr/bin/:/tmp/.mount_kotobaAbC123/usr/sbin/:/usr/local/bin:/usr/bin"),
                ("LD_LIBRARY_PATH", "/tmp/.mount_kotobaAbC123/usr/lib/:/tmp/.mount_kotobaAbC123/lib64/:/opt/cuda/lib64"),
                ("GDK_PIXBUF_MODULE_FILE", "/tmp/.mount_kotobaAbC123/usr/lib/gdk-pixbuf-2.0/2.10.0/loaders.cache"),
                ("XDG_DATA_DIRS", "/tmp/.mount_kotobaAbC123/usr/share/:/usr/local/share/:/usr/share/"),
                ("HOME", "/home/robin"),
                ("COMFYUI_ROOT", "/home/robin/comfy/ComfyUI"),
            ]),
            Some(OsStr::new(APPDIR)),
        );
        assert_eq!(
            found,
            vec![
                change("PYTHONHOME", None),
                change("PYTHONPATH", None),
                change("PATH", Some("/usr/local/bin:/usr/bin")),
                change("LD_LIBRARY_PATH", Some("/opt/cuda/lib64")),
                change("GDK_PIXBUF_MODULE_FILE", None),
                change("XDG_DATA_DIRS", Some("/usr/local/share/:/usr/share/")),
            ]
        );
    }

    #[test]
    fn leaves_the_rest_alone() {
        // Not from the AppImage: only PYTHONHOME goes.
        let found = changes(vars(&[("PYTHONHOME", "/nonexistent"), ("PATH", "/usr/bin"), ("PYTHONPATH", "/home/robin/lib")]), None);
        assert_eq!(found, vec![change("PYTHONHOME", None)]);
        // A folder that only starts with the same letters isn't in it.
        let found = changes(vars(&[("PATH", "/tmp/.mount_kotobaAbC1234/bin:/usr/bin"), ("OWD", "/home/robin")]), Some(OsStr::new(APPDIR)));
        assert!(found.is_empty(), "{found:?}");
        // Nor is everything when APPDIR says nothing useful.
        for appdir in ["", "/", "usr"] {
            let found = changes(vars(&[("PATH", "/usr/bin")]), Some(OsStr::new(appdir)));
            assert!(found.is_empty(), "{appdir}: {found:?}");
        }
    }
}
