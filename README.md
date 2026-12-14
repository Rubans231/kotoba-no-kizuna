# Kotoba no Kizuna

https://github.com/user-attachments/assets/1a09a0ed-b484-4827-8663-206352915135

言葉の絆, "bonds of words". A desktop app for learning Japanese by chatting with AI
companions. It runs entirely on your machine, against your own local model.

- **Chat** with companions who teach vocabulary in context
- **Study** them, or any other topic, in decks with spaced repetition
- **Plan** any subject with the headmaster, and learn it from your own material
- **Generate** cards from your own notes
- **Collect** companions through gacha, or have the model invent new ones
- **Bond** with them to unlock better teaching
- **Draw** new companions with a local ComfyUI (optional)

## Get started

| I want to | Read |
|---|---|
| Use the app on Windows, macOS or Linux | [Install](docs/install.md) |
| Run or build it from source | [Development](docs/development.md) |
| Add character art | [ComfyUI setup](src-tauri/comfyui/README.md) |

From source, with the [prerequisites](docs/development.md#1-install-prerequisites)
installed:

```bash
# Terminal 1: model server
llama-server -hf ggml-org/gemma-4-E4B-it-GGUF:Q4_0 -c 8192 --port 8080

# Terminal 2: app
npm install
npm run tauri dev
```

Ollama needs three settings:
[Install → Ollama](docs/install.md#option-b-ollama).

## Documentation

**Setup**

- [Install](docs/install.md)
- [ComfyUI setup](src-tauri/comfyui/README.md)
- [Configuration](docs/configuration.md)
- [Troubleshooting](docs/troubleshooting.md)

**How the app works**

- [Subjects, the headmaster and the internet](docs/subjects.md)
- [Study: decks, cards and options](docs/study.md)
- [Teaching in chat](docs/teaching.md)
- [Companions](docs/companions.md)
- [Abilities](docs/abilities.md)
- [Banners and currency](docs/banners.md)
- [Daily commissions](docs/commissions.md)
- [Character art](docs/art-and-lora.md)
- [Voices](docs/voices.md)

**Contributing**

- [Development](docs/development.md)
- [Architecture](docs/architecture.md)
- [Releasing](docs/releasing.md)

## Built with

Tauri 2 (Rust), React 19, TypeScript, Zustand, SQLite, lindera, ONNX Runtime.

Word meanings come from [JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project)
by the Electronic Dictionary Research and Development Group, under CC BY-SA 4.0.

## Planned

- Shop with daily and weekly rotation
- Voices for the companions
- Seasonal events and outfits
- Companion expressions and animation
- Desktop overlay with OCR and clipboard translation
