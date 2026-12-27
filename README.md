# Kotoba no Kizuna

https://github.com/user-attachments/assets/1a09a0ed-b484-4827-8663-206352915135

言葉の絆, "bonds of words". A desktop app for learning Japanese by chatting with AI
companions. It runs entirely on your machine, against your own local model.

- **Chat** with companions who teach vocabulary in context
- **Study** them, or any other topic, in decks with spaced repetition
- **Plan** any subject with the headmaster, and learn it from your own material
- **Generate** cards from your own notes
- **Collect** companions through gacha, or have the model invent new ones
- **Shop** for gifts and study boosts that change every day, and a companion of the month
- **Bond** with them to unlock better teaching
- **Talk** to them by voice: they answer aloud, and hear what you say
- **Draw** new companions with a local ComfyUI (optional)

## Get started

Download the **complete** edition from
[Releases](https://github.com/Rubans231/kotoba-no-kizuna/releases): on first start it
looks at your computer and downloads models that suit it, like a game's graphics
settings. The **lean** edition is the app alone, for model servers you run yourself.

| I want to | Read |
|---|---|
| Use the app on Windows, macOS or Linux | [Install](docs/install.md) |
| Run or build it from source | [Development](docs/development.md) |
| Add character art | [ComfyUI setup](src-tauri/comfyui/README.md) |

From source, with the [prerequisites](docs/development.md#1-install-prerequisites)
installed:

```bash
# Terminal 1: model server
llama-server -hf ggml-org/gemma-4-E4B-it-GGUF:Q4_0 -c 16384 -np 1 --port 8080

# Terminal 2: app
pnpm install
pnpm tauri dev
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
- [Lectures and homework](docs/lectures.md)
- [Getting started](docs/getting-started.md)
- [Video (cutscenes)](docs/video.md)
- [Stories and moments](docs/stories.md)
- [Study: decks, cards and options](docs/study.md)
- [Teaching in chat](docs/teaching.md)
- [How the app learns about you](docs/learning.md)
- [Companions](docs/companions.md)
- [Talents](docs/talents.md)
- [Banners and currency](docs/banners.md)
- [Shop](docs/shop.md)
- [Daily commissions](docs/commissions.md)
- [Character art](docs/art-and-lora.md)
- [Voices](docs/voices.md)

**Contributing**

- [Development](docs/development.md)
- [Architecture](docs/architecture.md)
- [Building and publishing, step by step](docs/building.md)
- [Releasing](docs/releasing.md)

## Built with

Tauri 2 (Rust), React 19, TypeScript, Zustand, SQLite, lindera, ONNX Runtime.

Word meanings come from [JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project)
by the Electronic Dictionary Research and Development Group, under CC BY-SA 4.0.

## Planned

- Seasonal events and outfits
- Companion expressions and animation
- Desktop overlay with OCR and clipboard translation

### The 3D world

Rework the whole 3D world in an anime style, like Genshin Impact, Wuthering Waves and Persona, where
you can interact with as much as possible. Step by step, starting with a good-looking main character.
What is there now is described in [The world](docs/world.md).

- [x] A good-looking main character, made after her character sheet
- [x] Natural movement: idling, walking, jogging, sprinting, slowing down to a stop; a button for walk or jog
- [x] Companions in the same style, in 3D (Aoi, Rin, Yui and Sora so far)
- [ ] The rest of the world in the anime style
- [ ] Stealing cars
- [ ] Running over NPCs
- [ ] Guns
- [ ] Destroying things
- [ ] Police
- [ ] Prison
- [ ] Ambulances
- [ ] Reconstruction of what was destroyed

## License

[MIT](LICENSE). Models you download separately have their own licenses.
