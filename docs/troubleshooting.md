# Troubleshooting

Art and training errors appear in the **Log** panel, top right.

## Chat

**"Couldn't reach the local model server"**

1. Check that the server is running:

   ```bash
   curl http://localhost:8080/v1/models     # llama-server
   curl http://localhost:11434/v1/models    # Ollama
   ```

2. If it uses another address, set `LOCAL_LLM_BASE_URL`.
3. Restart the app after changing [settings](configuration.md).

**Replies are garbled or fail to parse (Ollama)**: set
`LOCAL_LLM_STRUCTURED_OUTPUT=json_schema`.

**"model not found" (Ollama)**: set `LOCAL_LLM_MODEL` to a name shown by `ollama list`.

**401 error**: set `LOCAL_LLM_API_KEY` to the key llama-server was started with.

**Replies are cut off or forget the conversation**: raise the context to 8192 or
more. llama-server: `-c 8192`. Ollama: `OLLAMA_CONTEXT_LENGTH=8192`.

**Replies are slow**: the model may not fit in VRAM. Use a smaller one.

## Database

**"migration N was previously applied but is missing in the resolved migrations"**: the
database was last used by a newer version of the app than the one running. Your data is
intact.

1. Installed app: install the newest release.
2. From source: check which branch you are on, then switch to the newest one.

   ```bash
   git branch --show-current
   git fetch origin
   git switch main
   git pull --ff-only origin main
   ```

   If the newer code isn't merged yet, switch to its branch instead of `main`.
3. If you just added a migration, check that it is registered in
   `src-tauri/src/main.rs`.

To start over with an empty database instead, run `./scripts/reset-dev-db.sh`. It keeps
the old one as a backup. If the app still opens, **Settings → Reset all progress** does the
same.

## Character art

**"Couldn't start ..."**: the message ends with the last lines of the engine's log and says
where the rest is. Check the paths in [Configuration](configuration.md#engines-started-by-the-app).

**"Couldn't start .../python: it stopped while starting" with "No module named
'encodings'"**: that Python can't find its own files. The AppImage used to cause this: it
gave ComfyUI's Python its own `PYTHONHOME`. The app now starts engines without the
AppImage's variables; if it still happens, run
`<venv>/bin/python -c "import encodings"` in a terminal. If that fails too, the Python the
venv was made from has moved or was removed (see `home =` in `<venv>/pyvenv.cfg`): make
the venv again.

**"ComfyUI was updated but its Python packages weren't: comfy_aimdo is missing"** (in the log:
`ModuleNotFoundError: No module named '...'`): ComfyUI's code is newer than the packages in its
venv. The app never updates a ComfyUI it finds (`~/comfy/ComfyUI`, `COMFYUI_ROOT`), nor does
`setup_comfyui.py` on an existing one; a `git pull`, ComfyUI-Manager's update or `comfy update`
brings new code, and newer ComfyUI needs new packages (`comfy-aimdo` for one). The message lists
what is missing. **Repair ComfyUI** (on the notification, which comes as soon as background
generation or a character's art fails for it, or on the Studio's error) installs what ComfyUI's `requirements.txt` and its custom nodes' list that the
venv doesn't have, into that venv only (the one ComfyUI is started with, `COMFYUI_PYTHON`), with
uv (the app's or yours) or else the venv's pip. Packages that are there are kept; new ones get the
tested version from `tested-versions.json` when it fits, else what ComfyUI asks for; PyTorch and
the graphics card's packages are never changed. With **Fix problems like this by itself** ticked
(setting `autoFix`), the app does this on its own and starts ComfyUI again, once. Whatever had failed for want of it is
made then, wherever the repair was started. What it ran and
printed is in `logs/comfyui-repair.log` next to `comfyui.log`. By hand:

```bash
uv pip install --python ~/comfy/.venv/bin/python -r ~/comfy/ComfyUI/requirements.txt
# or: ~/comfy/.venv/bin/python -m pip install -r ~/comfy/ComfyUI/requirements.txt
```

If ComfyUI's Python isn't in a venv, the app installs nothing and says the command to run.

**"Couldn't reach ComfyUI"**: let the app start it (**Settings > Engines**), or start it with `comfy launch`, then press **Try again** in the
Studio or restart the app.
If it uses another address, set `COMFYUI_BASE_URL`.

**"ComfyUI rejected the workflow"**: a node, option or model is missing. With ComfyUI
running, list what is missing from `src-tauri/comfyui/`:

```bash
python setup_comfyui.py --check
```

Then run `python setup_comfyui.py` to install it, and restart ComfyUI.

**Errors mentioning KotobaCombineReferences**: run `python setup_comfyui.py` to copy the
app's own node into ComfyUI, then restart ComfyUI.

**"Node 'Anima IP-Adapter Loader (SigLIP2)' not found"**: install the IP-Adapter pack,
its model and SigLIP2 by running `python setup_comfyui.py`, then restart ComfyUI and the
app.

**"Timed out waiting for ComfyUI"**: an image took over 5 minutes. On the first
reference-image render, ComfyUI may still be downloading SigLIP2; its terminal shows
this. Restart the app when it finishes.

**"scheduler: 'beta57' not in …"**: install
[RES4LYF](https://github.com/ClownsharkBatwing/RES4LYF) and restart ComfyUI.

**"The safetensors file is corrupt/incomplete"**: a download was interrupted. Run
`python setup_comfyui.py`; it downloads incomplete files again.

**Errors mentioning AnimaIPAdapter inputs**: the wrong IP-Adapter pack is
installed. Remove `comfyui-anima-ipadapter` and install
[`ComfyUI-Anima_IP-Adapter`](https://github.com/LuciferTC9527/ComfyUI-Anima_IP-Adapter).

**"no output file … was found"**: set `COMFYUI_OUTPUT_DIR` to the full path of
ComfyUI's output folder.

**"SAM2 model not installed"**: run `./scripts/download-sam2.sh`, then restart the app.

**"Couldn't isolate the character" after 3 attempts**: restart the app to try again.

**No sprite or splash art**: approve the companion's design and images in the
[Studio](art-and-lora.md#studio).

**Out of memory**: the model server and ComfyUI share the GPU. Use a smaller chat
model or stop the server while art generates.

## LoRA training

**"Training script not found"**: set `KOHYA_TRAIN_SCRIPT`, or remove it to use the
bundled script.

**"training tools not installed"**: run `python setup_comfyui.py --training` from
`src-tauri/comfyui/`, then restart the app.

**"LoRA waiting for GPU"**: stop the model server, or run it on the CPU. Training starts by
itself. See [LoRA training](../src-tauri/comfyui/README.md#optional-lora-training).

**"CUDA out of memory"**: close other programs that use the GPU. If it still fails, set
`KOTOB_BLOCKS_TO_SWAP=26` in [`.env`](configuration.md#where-to-put-settings), which uses
less GPU memory and is slower. Then restart the app.

**"trained LoRA not found"**: the file was deleted, usually by reinstalling ComfyUI. The
app trains it again. To use a backup instead, put the file back in `ComfyUI/models/loras/`
and restart the app.

**Nothing happens**: check that training is turned on in **Settings** and not paused. Then look for a failed companion in the **Log** panel and for
`training.log` in her folder under `lora_datasets/`
([location](configuration.md#file-locations)). Failed companions are retried when the app
starts.

**The LoRA doesn't look like the character**: follow
[Test a LoRA by hand](art-and-lora.md#test-a-lora-by-hand).

## Installing

**macOS says the app is damaged**:

```bash
xattr -dr com.apple.quarantine "/Applications/kotoba-no-kizuna.app"
```

**"GLIBC_2.xx not found" on Linux**: the system is older than the
[requirements](install.md#requirements). Upgrade it or
[build from source](development.md) on it.

**Blank window or crash at start on Linux**: start the app with
`GDK_BACKEND=x11 WEBKIT_DISABLE_DMABUF_RENDERER=1`:

```bash
GDK_BACKEND=x11 WEBKIT_DISABLE_DMABUF_RENDERER=1 kotoba-no-kizuna     # installed
GDK_BACKEND=x11 WEBKIT_DISABLE_DMABUF_RENDERER=1 pnpm tauri dev    # from source
```

## Development

**Buttons do nothing in the browser**: `pnpm dev` has no backend. Use
`pnpm tauri dev`.

**AppImage build fails with "failed to run linuxdeploy"**: run
`pnpm tauri build --verbose --bundles appimage` to see the cause.

| Cause | Fix |
|---|---|
| `strip` errors (Arch, Fedora) | Prefix the command with `NO_STRIP=true` |
| `Permission denied: "/usr/bin/..."` | linuxdeploy can't read that file. Fix its permissions or remove it |
