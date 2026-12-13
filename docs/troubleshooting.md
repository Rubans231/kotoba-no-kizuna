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

## Character art

**"Couldn't reach ComfyUI"**: start it with `comfy launch`, then restart the app.
If it uses another address, set `COMFYUI_BASE_URL`.

**"ComfyUI rejected the workflow"**: a node or model is missing. With ComfyUI
running, list what is missing from `src-tauri/comfyui/`:

```bash
python setup_comfyui.py --check
```

**Errors mentioning AnimaIPAdapter inputs**: the wrong IP-Adapter pack is
installed. Remove `comfyui-anima-ipadapter` and install
[`ComfyUI-Anima_IP-Adapter`](https://github.com/LuciferTC9527/ComfyUI-Anima_IP-Adapter).

**"no output file … was found"**: set `COMFYUI_OUTPUT_DIR` to the full path of
ComfyUI's output folder.

**"SAM2 model not installed"**: run `./scripts/download-sam2.sh`, then restart the app.

**"Couldn't isolate the character" after 3 attempts**: restart the app to try again.

**Out of memory**: the model server and ComfyUI share the GPU. Use a smaller chat
model or stop the server while art generates.

## LoRA training

**"Training script not found"**: set `KOHYA_TRAIN_SCRIPT`, or remove it to use the
bundled script.

**"python not found" or "kohya sd-scripts not found"**: follow
[LoRA training setup](../src-tauri/comfyui/README.md#optional-lora-training).

**"only … MiB free on GPU"**: stop the model server and ComfyUI, then restart the
app. `KOTOB_IGNORE_GPU=1` skips the check.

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

**Blank window on Linux**: start with
`WEBKIT_DISABLE_DMABUF_RENDERER=1 kotoba-no-kizuna`.

## Development

**"migration N was previously applied but is missing"**: the database was made by
a build with more migrations. Switch back to that branch, or delete the database
and all progress with `./scripts/reset-dev-db.sh`. After adding a migration, check
that it is registered in `src-tauri/src/main.rs`.

**Buttons do nothing in the browser**: `npm run dev` has no backend. Use
`npm run tauri dev`.

**AppImage build fails with "failed to run linuxdeploy"**: run
`npm run tauri build -- --verbose --bundles appimage` to see the cause.

| Cause | Fix |
|---|---|
| `strip` errors (Arch, Fedora) | Prefix the command with `NO_STRIP=true` |
| `Permission denied: "/usr/bin/..."` | linuxdeploy can't read that file. Fix its permissions or remove it |
