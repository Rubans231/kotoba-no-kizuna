# Video (cutscenes)

The app can make a short video of a character from her splash art with a video model in ComfyUI, for the featured characters of this month and the next. They show on the profile (hero: "Cutscene (video)"). It is off by default (Settings > Models > Video).

## What to use on a 12 GB card
Researched in December 2026 from blogs and vendor pages, not measured here. Check them yourself.
- **LTX-2.5** (distilled, community GGUF Q4 about 12 GB): the only local one with generated sound, up to 50 fps. About 5 minutes a clip on an RTX 3060 12 GB with `--reserve-vram 2`. Gated on Hugging Face (request access, accept the licence); community licence, free under $10M a year. Its sound is generic: character speech should come from the app's voices.
- **Wan 2.2 I2V A14B**, GGUF Q4_K_M with the 4-step lightx2v LoRA: best image-to-video quality, silent, Apache 2.0, about 30 GB of files, about 5 minutes a clip on a 3060.
- **Wan 2.2 TI2V-5B**: small and quick (8 GB minimum), lower quality, the fallback when disk is short.
ComfyUI 0.48 has the nodes for LTX and Wan, and ComfyUI-GGUF loads the quantized files. Models are several GB each: put them on a drive with room (`extra_model_paths.yaml`).

## Where the models come from
The app never downloads video models by itself, and never talks to Hugging Face for them without you. Either:
- download them yourself (for gated ones like LTX, request access with your own Hugging Face account first) and put them in ComfyUI's folders: `models/diffusion_models` or `models/unet` (GGUF), `models/text_encoders`, `models/vae`, `models/loras`, as the model's ComfyUI page says; or
- download them with ComfyUI's own tools (its template browser, or `huggingface-cli` with your token).
The app only uses what ComfyUI has. An in-app download button with your Hugging Face token would be a separate, opt-in feature (the downloader only reaches Hugging Face and GitHub, on a click, with pinned checksums); it is not built.

## Guided by a voice line and keyframes
A cutscene can be made to fit a line the character says, and to go between pictures:
- **Voice**: with "Make it fit a line she says" on, the app speaks a line in her voice (the same TTS and seed as in chat), keeps it as one WAV file and gives it to the workflow's LoadAudio node (`audio_node_id`); the clip is as long as the line plus a breath (at most 10 s). Use a workflow that takes sound as input (LTX audio-to-video, Wan speech-to-video or similar); one that doesn't will fail with a clear message, so leave the option off for it.
- **Keyframes**: the first picture is where it starts (`image_node_id`), the second where it ends (`end_image_node_id`), more in between (`keyframe_node_ids`). Today the cutscene of a character uses one (her splash art); the code takes several so that a story can give it a storyboard.

## Setting it up
The app ships no video workflow: models and nodes change too often.
1. In ComfyUI, make a workflow that works by hand: Load Image, prompt, the model, **Save Video**.
2. Export it with *Export (API)* into `src-tauri/comfyui/workflows/video.json`.
3. Copy `src-tauri/comfyui/configs/video.json.example` to `video.json` in the same folder and put in the node ids and field names of your export: prompt, negative prompt, the image node, size, length in frames, frame rate, a seed, and the save node. `frames_step` is 8 for LTX (8n+1 frames) and 4 for Wan.
4. Turn on Settings > Models > Video. The first clip is made when the featured character has splash art and nothing else needs the card.

Videos are kept in `<app data>/generated_images/videos/`. The language model is stopped while one is made and restarted when you chat.

## How it works
`generate_character_video` (Rust, `ai/comfyui.rs`) uploads the still, patches the workflow through the config, submits it, waits up to an hour, finds the file by a unique name and copies it. The producer is `src/lib/generation/videoClips.ts` (one at a time, pausable, only what is missing). Playback is `ClipPlayer`: muted first, a button for sound, the still with reduced motion or if the webview cannot decode the file.

## Known limits
- Untested here with a real model: no video weights are installed on the development machine.
- The webview (WebKitGTK on Linux) needs GStreamer codec plugins to play mp4/webm; if the clip does not play, the still shows.
- No transparent video: the chat sprite stays 2D.

## Where this goes: cutscenes that teach
The plan is a **campaign mode**: a story for a subject, told in scenes. Each scene has a script (written by the local model from what the player studied), keyframe pictures of the characters (the app already draws them), her spoken lines (TTS) and a cutscene made to fit them. The player watches, answers questions about what was shown, and the scene's words become cards. Storylines and the scene format are the next piece; what exists now is the part below them: still to clip, voice to clip, keyframes to clip.
