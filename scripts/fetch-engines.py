"""Download the engines the complete edition ships into src-tauri/engines/.

    python3 -I scripts/fetch-engines.py [linux-x64 | windows-x64 | macos-arm64]

Without an argument, for this computer. Each archive is pinned to a release
and checked against its SHA-256 before anything is unpacked. Afterwards:

    src-tauri/engines/llama/   llama-server and its libraries (llama.cpp)
    src-tauri/engines/speech/  speech, for voices and speech recognition (speech.cpp)
    src-tauri/engines/uv/      uv, which installs ComfyUI's Python on request

Symbolic links are replaced by copies, because installers don't keep them.
The models are not shipped; the app downloads them on first run.
"""

import hashlib
import io
import platform
import re
import shutil
import stat
import sys
import tarfile
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "src-tauri" / "engines"

LLAMA = "https://github.com/ggml-org/llama.cpp/releases/download/b12977"
SPEECH = "https://github.com/nyosegawa/speech.cpp/releases/download/v0.18.1"
UV = "https://github.com/astral-sh/uv/releases/download/0.13.13"

# folder -> (url, sha256). Vulkan builds use any graphics card, and fall back to the processor.
ENGINES = {
    "linux-x64": {
        "llama": (f"{LLAMA}/llama-b12977-bin-ubuntu-vulkan-x64.tar.gz", "0c594d3959fc30b3bec61f7a6a488552bc78d97f3793ebd9e96400a4c168381a"),
        "speech": (f"{SPEECH}/speech-0.18.1-linux-x64-vulkan.zip", "2116abbd2a85f762a8003906d60fe28d4f1acaa27dec7d563399063e7bf6c5f8"),
        "uv": (f"{UV}/uv-x86_64-unknown-linux-gnu.tar.gz", "f5721ccf97321af0b405ca7d615a830a332848e3dfb293bcd93e95c829ab37a9"),
    },
    "windows-x64": {
        "llama": (f"{LLAMA}/llama-b12977-bin-win-vulkan-x64.zip", "7eb25d19b6279242eadcd6bca45a1ffb2660b7de7fe074014ae6e2dc739c511f"),
        "speech": (f"{SPEECH}/speech-0.18.1-windows-x64-vulkan.zip", "aa4221da68a04693195ee534a5370d54c0a5564728d98b71d80e46a391bf3695"),
        "uv": (f"{UV}/uv-x86_64-pc-windows-msvc.zip", "b656d0fee47bfac6d2656743c74131b248aaadcfa7359fa0b0c05b07d8ed576a"),
    },
    "macos-arm64": {
        "llama": (f"{LLAMA}/llama-b12977-bin-macos-arm64.tar.gz", "3eca6041c3a4e1a42c56136c34b88c55f5dc52028b8947f3e688548de1d7b1c9"),
        "speech": (f"{SPEECH}/speech-0.18.1-macos-arm64-metal.zip", "e423969b88718ee1b9cf63ed29e7fea4f69eb45fbf93d53aca0fd60eba660f96"),
        "uv": (f"{UV}/uv-aarch64-apple-darwin.tar.gz", "9e859ab62a9ad9a37ad8f33bb6982fd1529f1d6cd166355b77eb30fec703a5e5"),
    },
}

# The program in each folder, which has to be executable.
PROGRAMS = {"llama": "llama-server", "speech": "speech", "uv": "uv"}


def this_platform() -> str:
    system, machine = platform.system(), platform.machine().lower()
    if system == "Linux" and machine in ("x86_64", "amd64"):
        return "linux-x64"
    if system == "Windows" and machine in ("x86_64", "amd64"):
        return "windows-x64"
    if system == "Darwin" and machine == "arm64":
        return "macos-arm64"
    sys.exit(f"No engines are shipped for {system} on {machine}.")


def download(url: str, sha256: str) -> bytes:
    print(f"fetching {url.rsplit('/', 1)[1]}", flush=True)
    with urllib.request.urlopen(url, timeout=120) as response:
        data = response.read()
    actual = hashlib.sha256(data).hexdigest()
    if actual != sha256:
        sys.exit(f"{url} has SHA-256 {actual}, not {sha256}. Nothing was unpacked.")
    return data


def unpack_tar(data: bytes, dest: Path) -> None:
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        members = {m.name: m for m in archive.getmembers()}

        def resolve(member: tarfile.TarInfo) -> tarfile.TarInfo:
            # Follow links (within the archive) to the file they name.
            for _ in range(10):
                if not member.issym():
                    return member
                target = str(Path(member.name).parent / member.linkname)
                member = members[target]
            raise ValueError(f"link loop at {member.name}")

        for member in members.values():
            if member.isdir():
                continue
            source = resolve(member)
            if not source.isfile():
                continue
            # Archives hold one top folder (llama-b12977/, uv-x86_64-.../); drop it.
            name = Path(*Path(member.name).parts[1:]) if len(Path(member.name).parts) > 1 else Path(member.name)
            if ".." in name.parts:
                raise ValueError(f"unsafe path {member.name}")
            target = dest / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(archive.extractfile(source).read())
            target.chmod(0o755 if source.mode & 0o111 else 0o644)


def unpack_zip(data: bytes, dest: Path) -> None:
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for info in archive.infolist():
            name = Path(info.filename)
            if info.is_dir() or ".." in name.parts or name.is_absolute():
                continue
            target = dest / name
            target.parent.mkdir(parents=True, exist_ok=True)
            mode = info.external_attr >> 16
            if stat.S_ISLNK(mode):
                # The link's text is the name of the file next to it.
                linked = (name.parent / archive.read(info).decode()).as_posix()
                target.write_bytes(archive.read(linked))
            else:
                target.write_bytes(archive.read(info))
            target.chmod(0o755 if mode & 0o111 else 0o644)


def version_chain(name: str) -> tuple[str, int] | None:
    """libggml.so.1.2.0 -> ("libggml", 3); libggml.1.dylib -> ("libggml", 1)."""
    found = re.fullmatch(r"(lib.+?)\.so((?:\.\d+)*)", name) or re.fullmatch(r"(lib.+?)((?:\.\d+)*)\.dylib", name)
    return (found[1], found[2].count(".")) if found else None


# Libraries a program provably doesn't load (checked with readelf): speech is linked statically.
UNUSED = {"linux-x64": {"speech": ("libspeech.so",)}}


def prune(dest: Path, folder: str, platform_name: str, program: str) -> None:
    """What the app doesn't run: headers, other tools, unused or duplicate libraries."""
    chains: dict[str, set[int]] = {}
    for file in dest.iterdir():
        if (chain := version_chain(file.name)) is not None:
            chains.setdefault(chain[0], set()).add(chain[1])
    unused = UNUSED.get(platform_name, {}).get(folder, ())
    for file in dest.iterdir():
        name = file.name
        for_building = file.suffix in (".h", ".lib")
        # llama.cpp ships every tool; only llama-server is wanted.
        other_tool = (
            folder == "llama"
            and not name.startswith("lib")
            and not name.upper().startswith("LICENSE")
            and file.suffix in ("", ".exe")
            and name != program
        )
        other_impl = "-impl" in name and "server-impl" not in name
        # Programs load libraries by the name with one number: libllama.so.1.
        chain = version_chain(name)
        duplicate = chain is not None and 1 in chains[chain[0]] and chain[1] != 1
        if for_building or other_tool or other_impl or duplicate or name.startswith(unused):
            file.unlink()


def main() -> None:
    name = sys.argv[1] if len(sys.argv) > 1 else this_platform()
    if name not in ENGINES:
        sys.exit(f"Unknown platform {name}. Choose from: {', '.join(ENGINES)}")
    for folder, (url, sha256) in ENGINES[name].items():
        dest = ROOT / folder
        shutil.rmtree(dest, ignore_errors=True)
        dest.mkdir(parents=True)
        data = download(url, sha256)
        (unpack_zip if url.endswith(".zip") else unpack_tar)(data, dest)
        program = dest / (PROGRAMS[folder] + (".exe" if name.startswith("windows") else ""))
        if not program.is_file():
            sys.exit(f"{program} is missing from {url}.")
        program.chmod(0o755)
        prune(dest, folder, name, program.name)
        size = sum(f.stat().st_size for f in dest.rglob("*") if f.is_file())
        print(f"ok       engines/{folder}: {size / 1e6:.0f} MB")


if __name__ == "__main__":
    main()
