#!/usr/bin/env python3
"""Sets the app's version everywhere it is written, for a release (docs/releasing.md):
package.json, src-tauri/Cargo.toml, and src-tauri/tauri.conf.json (`version`, and
`bundle.windows.wix.version`, which counts years from 2000: 2026.2.0 is 26.2.0).

Run: python3 -I scripts/set-version.py 2026.2.0
Then: pnpm install --lockfile-only && (cd src-tauri && cargo check) to update the lock files."""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def set_version(root: Path, version: str) -> None:
    match = re.fullmatch(r"(\d{4})\.(\d+)\.(\d+)", version)
    if not match:
        sys.exit(f"{version!r} isn't YEAR.RELEASE.FIX, such as 2026.2.0")
    year, release, fix = (int(x) for x in match.groups())
    if not 2000 <= year <= 2255:
        sys.exit("The year must be between 2000 and 2255 (Windows Installer's limit)")
    msi = f"{year - 2000}.{release}.{fix}"

    # Text edits, not JSON rewrites, so the files keep their formatting.
    package = root / "package.json"
    text = package.read_text()
    text, n = re.subn(r'("version":\s*")[^"]*(")', rf"\g<1>{version}\g<2>", text, count=1)
    assert n == 1, "no version in package.json"
    package.write_text(text)

    cargo = root / "src-tauri" / "Cargo.toml"
    text = cargo.read_text()
    text, n = re.subn(r'(?m)^(version\s*=\s*")[^"]*(")', rf"\g<1>{version}\g<2>", text, count=1)
    assert n == 1, "no version in Cargo.toml"
    cargo.write_text(text)

    conf = root / "src-tauri" / "tauri.conf.json"
    text = conf.read_text()
    text, n = re.subn(r'(?m)^(  "version":\s*")[^"]*(")', rf"\g<1>{version}\g<2>", text, count=1)
    assert n == 1, "no top-level version in tauri.conf.json"
    text, n = re.subn(r'("wix":\s*\{[^}]*?"version":\s*")[^"]*(")', rf"\g<1>{msi}\g<2>", text, count=1, flags=re.S)
    assert n == 1, "no bundle.windows.wix.version in tauri.conf.json"
    conf.write_text(text)
    json.loads(text)  # Still valid.
    print(f"Version {version} (Windows Installer {msi}) in package.json, Cargo.toml and tauri.conf.json")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    set_version(ROOT, sys.argv[1])
