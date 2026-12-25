"""Install ComfyUI with the nodes and models this project's workflows need.

    pip install comfy-cli
    python setup_comfyui.py --gpu nvidia     # or: amd, m-series, cpu
    comfy launch
    python setup_comfyui.py --check          # with ComfyUI running
    python setup_comfyui.py --training       # optional: LoRA training tools

Needs only the Python standard library plus the `comfy` command. Safe to
re-run: an existing install is kept, and models already on disk are skipped.
See README.md in this folder for the manual equivalent.

What it installs gets the versions in tested-versions.json: ComfyUI's commit,
each node's version or commit, and (on a fresh install) the Python packages.
--latest takes the newest of everything instead. To update the versions, run
`comfy node save-snapshot` on a setup that works and copy the file over
tested-versions.json.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent

# The app's workflows need all of these. ComfyUI rejects a prompt containing
# any unknown node or option.
REQUIRED_NODES = [
    "comfyui-impact-pack",     # ImpactWildcardProcessor, ImpactSwitch, ToDetailerPipe, SAMLoader
    "comfyui-impact-subpack",  # UltralyticsDetectorProvider
    "comfyui-image-saver",     # Image Saver Simple / Metadata, Input Parameters
    "comfyui-lora-manager",    # Lora Loader, TriggerWord Toggle
    "comfyui-ppm",             # CLIPNegPip
    "comfyui-easy-use",        # easy int, easy showAnything
    "comfyui-kjnodes",         # WidgetToString, ImageResizeKJv2
    "rgthree-comfy",           # Seed (rgthree)
    "https://github.com/ClownsharkBatwing/RES4LYF",  # the beta57 scheduler
    # AnimaIPAdapterLoader / Apply. Not in the registry. Wenaka2004's
    # comfyui-anima-ipadapter has the same node names but different inputs.
    "https://github.com/LuciferTC9527/ComfyUI-Anima_IP-Adapter",
]

# Our own nodes, copied from this folder.
BUNDLED_NODES = HERE / "custom_nodes"

# Not used by the app; handy for working in ComfyUI by hand.
EXTRA_NODES = [
    "ComfyUI-GGUF",
    "ComfyUI_Comfyroll_CustomNodes",
    "ComfyUI-Danbooru-Gallery",
    "comfyui_ultimatesdupscale",  # t2i_upscale.json
]

ANIMA = "https://huggingface.co/circlestone-labs/Anima/resolve/main/split_files"
SIGLIP2 = "https://huggingface.co/google/siglip2-base-patch16-512/resolve/main"
MODELS = [
    # (url, folder under ComfyUI/models, size in bytes)
    (f"{ANIMA}/diffusion_models/anima-aesthetic-v1.1.safetensors", "diffusion_models", 4182230656),
    (f"{ANIMA}/text_encoders/qwen_3_06b_base.safetensors", "text_encoders", 1192135096),
    (f"{ANIMA}/vae/qwen_image_vae.safetensors", "vae", 253806246),
    (
        "https://huggingface.co/LuciferTC/Anima-IP-Adapter/resolve/main/ip_adapter-Character_Reference-10.safetensors",
        "ipadapter",
        503229576,
    ),
    # The IP-Adapter's image encoder. The node would download it during the
    # first render, which takes longer than the app waits for an image. It
    # treats config.json as "already downloaded", so that one comes last.
    (f"{SIGLIP2}/model.safetensors", "siglip2/siglip2-base-patch16-512", 1503344520),
    (f"{SIGLIP2}/config.json", "siglip2/siglip2-base-patch16-512", 276),
]
BASE_MODEL = (f"{ANIMA}/diffusion_models/anima-base-v1.0.safetensors", "diffusion_models", 4182218328)

# The tested setup, as a ComfyUI-Manager snapshot (`comfy node save-snapshot`).
TESTED = HERE / "tested-versions.json"
TESTED_PYTHON = (3, 12)
TESTED_CUDA = "13.0"
# PyTorch's build differs per graphics card; the tested one is NVIDIA's, so
# on other cards these are left to comfy-cli.
GPU_PACKAGES = {"torch", "torchvision", "torchaudio", "triton"}
GPU_PREFIXES = ("nvidia-", "cuda-")
# The installer's own tools: whichever version is running it.
NOT_PINNED = {"pip", "setuptools", "uv", "comfy-cli"}

# LoRA training. Its own environment, because sd-scripts pins versions that
# differ from ComfyUI's. train_anima_lora.sh looks in these two folders.
SD_SCRIPTS_REPO = "https://github.com/kohya-ss/sd-scripts"
SD_SCRIPTS_VERSION = "v0.13.1"
TRAINING_HOME = Path.home() / "comfy"
TORCH = ["torch==2.14.1", "torchvision==0.29.1", "--index-url", "https://download.pytorch.org/whl/cu130"]
TRAINING_CONSTRAINTS = HERE / "training-constraints.txt"

# The workflows the app submits. regional and t2i_upscale are manual-only.
APP_WORKFLOWS = ["t2i_base", "single_ipa", "double_ipa", "four_ipa", "i2i", "inpaint", "face_mask"]


def comfy(workspace: Path, *args: str) -> None:
    command = ["comfy", "--skip-prompt", f"--workspace={workspace}", *args]
    print("+", " ".join(command), flush=True)
    subprocess.run(command, check=True)


def folder_name(node: str) -> str:
    return node.rstrip("/").rsplit("/", 1)[-1].lower()


def git(folder: Path, *args: str) -> None:
    print("+ git -C", folder, *args, flush=True)
    subprocess.run(["git", "-C", str(folder), *args], check=True)


def tested() -> dict:
    return json.loads(TESTED.read_text(encoding="utf-8"))


def constraints(versions: dict, gpu: str | None) -> list[str]:
    """The snapshot's Python packages as `name==version` lines for pip/uv."""
    lines = []
    for spec in versions.get("pips", {}):
        name, pinned, _ = spec.partition("==")
        name = name.strip().lower()
        if not pinned or any(c in spec for c in " @/;") or name in NOT_PINNED:
            continue  # URLs and local paths aren't versions
        if (name in GPU_PACKAGES or name.startswith(GPU_PREFIXES)) and gpu != "nvidia":
            continue
        lines.append(spec.strip())
    return lines


def pinned(node: str, versions: dict) -> tuple[str, str | None]:
    """What to install for a node, and the commit to check out afterwards (git only)."""
    registry = versions.get("cnr_custom_nodes", {})
    if node in registry:
        return f"{node}@{registry[node]}", None
    for url, info in versions.get("git_custom_nodes", {}).items():
        if folder_name(url) == folder_name(node) and not info.get("disabled"):
            return url, info["hash"]
    return node, None


def check_out(node_dir: Path, node: str, commit: str) -> None:
    folder = next((p for p in node_dir.iterdir() if p.name.lower() == folder_name(node)), None)
    if folder is None:
        raise SystemExit(f"{node} was installed, but its folder isn't in {node_dir}.")
    try:
        git(folder, "checkout", "--quiet", commit)
    except subprocess.CalledProcessError:
        git(folder, "fetch", "--quiet", "origin", commit)  # a shallow clone
        git(folder, "checkout", "--quiet", commit)


def other_models(workspace: Path, folder: Path | None) -> Path | None:
    """The models folder of another ComfyUI on this computer, to take models from; None if there is none."""
    if folder is None or not folder.is_dir():
        return None
    mine = workspace / "models"
    if mine.exists() and folder.resolve() == mine.resolve():
        return None
    return folder


def reuse(source: Path, target: Path, size: int) -> bool:
    """Puts a model that is already on this computer in place instead of downloading it: as a
    hard link (no extra space, instant, both places keep it), or a copy on another disk."""
    if not source.is_file() or source.stat().st_size != size:
        return False
    target.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.link(source, target)
        print(f"Linked from {source}")
    except OSError:
        shutil.copy2(source, target)
        print(f"Copied from {source}")
    return True


def install(args: argparse.Namespace) -> None:
    workspace: Path = args.workspace
    versions = {} if args.latest else tested()
    fresh = not (workspace / "main.py").exists()

    # Constraints pin every package that pip or uv installs, including those
    # comfy-cli and the nodes install, to the tested version. Only on a fresh
    # install with the tested Python: they could downgrade an existing setup.
    pins = constraints(versions, args.gpu) if fresh else []
    if pins and sys.version_info[:2] != TESTED_PYTHON:
        print(f"Python {sys.version.split()[0]} isn't the tested {TESTED_PYTHON[0]}.{TESTED_PYTHON[1]}: packages aren't pinned.")
        pins = []
    if pins:
        with tempfile.NamedTemporaryFile("w", suffix="-constraints.txt", delete=False, encoding="utf-8") as file:
            file.write("\n".join(pins) + "\n")
        os.environ["PIP_CONSTRAINT"] = os.environ["UV_CONSTRAINT"] = file.name
    try:
        install_pinned(args, workspace, versions, fresh)
    finally:
        if pins:
            os.unlink(file.name)


def install_pinned(args: argparse.Namespace, workspace: Path, versions: dict, fresh: bool) -> None:
    if not fresh:
        print(f"ComfyUI already installed in {workspace}")
        commit = versions.get("comfyui")
        if commit and (workspace / ".git").exists():
            head = subprocess.run(["git", "-C", str(workspace), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
            if head and head != commit:
                print(f"  Note: it is at {head[:10]}; the app was tested with {commit[:10]}. It is left as it is.")
    else:
        command = ["install", f"--{args.gpu}"]
        if versions.get("comfyui"):
            command.append(f"--commit={versions['comfyui']}")
            if args.gpu == "nvidia":
                command.append(f"--cuda-version={TESTED_CUDA}")
        comfy(workspace, *command)

    # Packs installed by hand may differ in case from their registry ID;
    # installing again would leave two copies.
    node_dir = workspace / "custom_nodes"
    installed = {p.name.lower() for p in node_dir.iterdir() if p.is_dir()} if node_dir.is_dir() else set()
    checked_out = False
    for node in REQUIRED_NODES + (EXTRA_NODES if args.extras else []):
        if folder_name(node) in installed:
            print(f"Already installed: {folder_name(node)}")
            continue
        spec, commit = pinned(node, versions)
        comfy(workspace, "node", "install", "--exit-on-fail", spec)
        if commit:
            check_out(node_dir, spec, commit)
            checked_out = True
    if checked_out:
        # The nodes' requirements were installed for their newest commit.
        comfy(workspace, "node", "restore-dependencies")

    for source in sorted(p for p in BUNDLED_NODES.iterdir() if p.is_dir()):
        shutil.copytree(source, node_dir / source.name, dirs_exist_ok=True, ignore=shutil.ignore_patterns("__pycache__"))
        print(f"Installed: {source.name}")

    others = other_models(workspace, args.reuse_models_from)
    for url, folder, size in MODELS + ([BASE_MODEL] if args.base else []):
        filename = url.rsplit("/", 1)[1]
        # comfy-cli resolves --relative-path against the workspace, not models/.
        relative = f"models/{folder}"
        path = workspace / relative / filename
        if path.exists():
            if path.stat().st_size == size:
                print(f"Already downloaded: {relative}/{filename}")
                continue
            print(f"Incomplete, downloading again: {relative}/{filename}")
            path.unlink()
        if others and reuse(others / folder / filename, path, size):
            continue
        comfy(workspace, "model", "download", "--url", url, "--relative-path", relative, "--filename", filename)
    if others:
        # Trained LoRAs of the companions, so that they don't have to be trained again.
        for lora in sorted((others / "loras").glob("*.safetensors")):
            target = workspace / "models" / "loras" / lora.name
            if not target.exists():
                reuse(lora, target, lora.stat().st_size)

    print("\nDone. (Re)start ComfyUI with: comfy launch\nThen verify with:         python setup_comfyui.py --check")


def install_training(latest: bool) -> None:
    def run(*command: str, cwd: Path | None = None) -> None:
        print("+", " ".join(command), flush=True)
        subprocess.run(command, check=True, cwd=cwd)

    scripts = TRAINING_HOME / "sd-scripts"
    venv = TRAINING_HOME / ".venv"
    python = str(venv / "bin" / "python")
    TRAINING_HOME.mkdir(parents=True, exist_ok=True)
    if not scripts.exists():
        run("git", "clone", "--depth", "1", "--branch", SD_SCRIPTS_VERSION, "-c", "advice.detachedHead=false",
            SD_SCRIPTS_REPO, str(scripts))

    uv = shutil.which("uv")
    if not Path(python).exists():
        run(*([uv, "venv", "--python", "3.12"] if uv else [sys.executable, "-m", "venv"]), str(venv))
    pip = [uv, "pip", "install", "--python", python] if uv else [python, "-m", "pip", "install"]
    if not latest:
        pip += ["--constraint", str(TRAINING_CONSTRAINTS)]
    run(*pip, *TORCH)
    run(*pip, "-r", "requirements.txt", cwd=scripts)  # it contains "-e .", so cwd matters
    run(python, "-c", "import torch; assert torch.cuda.is_available(), 'PyTorch cannot see an NVIDIA GPU'")
    print("\nDone. Training starts by itself when the app is running and the GPU has enough free memory.")


def upstream(workflow: dict, node_id: str) -> set[str]:
    """Nodes that run to produce node_id's output."""
    seen: set[str] = set()
    todo = [node_id]
    while todo:
        current = todo.pop()
        if current in seen or current not in workflow:
            continue
        seen.add(current)
        todo += [v[0] for v in workflow[current]["inputs"].values() if isinstance(v, list) and v and isinstance(v[0], str)]
    return seen


def find_problems(object_info: dict) -> list[str]:
    problems: set[str] = set()
    for name in APP_WORKFLOWS:
        workflow = json.loads((HERE / "workflows" / f"{name}.json").read_text(encoding="utf-8"))
        output = json.loads((HERE / "configs" / f"{name}.json").read_text(encoding="utf-8"))["output_node_id"]
        runs = upstream(workflow, output)
        for node_id, node in workflow.items():
            kind = node["class_type"]
            if kind not in object_info:
                problems.add(f"missing node: {kind}")
                continue
            spec = object_info[kind].get("input", {})
            known = {**spec.get("required", {}), **spec.get("optional", {})}
            for field, value in node["inputs"].items():
                if not isinstance(value, str) or node_id not in runs or field not in known:
                    continue
                if kind in ("LoadImage", "LoadImageMask") and field == "image":
                    continue  # the app uploads its own image and fills this in
                # Older nodes list choices directly, newer ones under "options".
                kind_spec = known[field]
                choices = kind_spec[0]
                if choices == "COMBO" and len(kind_spec) > 1:
                    choices = kind_spec[1].get("options", [])
                if isinstance(choices, list) and value not in choices:
                    is_model = value.endswith((".safetensors", ".pt", ".pth", ".gguf"))
                    problems.add(f"missing model: {value} ({kind})" if is_model else f"missing option: {kind} {field} = {value}")
    return sorted(problems)


def find_bad_files(workspace: Path) -> list[str]:
    """ComfyUI lists a half-downloaded model like any other, then fails to load it."""
    if not (workspace / "models").is_dir():
        return []  # installed elsewhere, or on another machine
    problems = []
    for url, folder, size in MODELS:
        path = workspace / "models" / folder / url.rsplit("/", 1)[1]
        if not path.exists():
            problems.append(f"missing file: models/{folder}/{path.name}")
        elif path.stat().st_size != size:
            problems.append(f"incomplete file: {path} ({path.stat().st_size} of {size} bytes)")
    return problems


def check(url: str, workspace: Path) -> int:
    try:
        with urllib.request.urlopen(f"{url.rstrip('/')}/object_info", timeout=30) as response:
            object_info = json.load(response)
    except (urllib.error.URLError, TimeoutError) as error:
        print(f"Can't reach ComfyUI at {url}: {error}. Start it with `comfy launch`.")
        return 1
    problems = find_problems(object_info) + find_bad_files(workspace)
    if problems:
        problems.append("\nTo fix: run this script without --check, then restart ComfyUI.")
    print("\n".join(problems) or "OK: every node and model the app needs is available.")
    return 1 if problems else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--gpu", choices=["nvidia", "amd", "m-series", "cpu"], help="required for a fresh install")
    parser.add_argument("--workspace", type=Path, default=Path.home() / "comfy" / "ComfyUI", help="default: %(default)s")
    parser.add_argument(
        "--reuse-models-from",
        type=Path,
        default=Path.home() / "comfy" / "ComfyUI" / "models",
        help="take models (and trained LoRAs) from this folder of another ComfyUI instead of downloading them, if they are there; default: %(default)s",
    )
    parser.add_argument("--base", action="store_true", help="also download anima-base-v1.0 (training against Base)")
    parser.add_argument("--extras", action="store_true", help="also install optional node packs the app doesn't use")
    parser.add_argument("--training", action="store_true", help="only install the LoRA training tools (Linux, NVIDIA)")
    parser.add_argument("--latest", action="store_true", help="install the newest versions, not the tested ones in tested-versions.json")
    parser.add_argument("--check", action="store_true", help="only check a running ComfyUI")
    parser.add_argument("--url", default="http://127.0.0.1:8188", help="for --check; default: %(default)s")
    args = parser.parse_args()

    args.workspace = args.workspace.expanduser().resolve()
    if args.check:
        return check(args.url, args.workspace)
    if args.training and sys.platform != "linux":
        parser.error("LoRA training is only supported on Linux (or WSL2)")
    if args.gpu is None and not args.training and not (args.workspace / "main.py").exists():
        parser.error("--gpu is required to install ComfyUI")
    try:
        install_training(args.latest) if args.training else install(args)
    except FileNotFoundError as error:
        hint = " - run: pip install comfy-cli" if error.filename == "comfy" else ""
        print(f"`{error.filename}` not found{hint}", file=sys.stderr)
        return 1
    except subprocess.CalledProcessError as error:
        print(f"Command failed with exit code {error.returncode}. Fix the error above and re-run.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
