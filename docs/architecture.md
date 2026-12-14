# Architecture

```
React 19 + TypeScript + Zustand   src/
        │ Tauri commands                 │ tauri-plugin-sql
        ▼                                ▼
Rust backend                      SQLite (kotoba.db)
src-tauri/src/
        │
        ├── HTTP ──► model server (llama-server or Ollama)
        ├── HTTP ──► ComfyUI (optional)
        ├── process ► LoRA training script (optional)
        └── in-process: lindera tokenizer, SAM2 via ONNX Runtime
```

## Code layout

| Path | Contents |
|---|---|
| `src/features/` | One folder per screen or feature |
| `src/lib/study/` | Scheduling, search and statistics, with tests |
| `src/lib/` | Logic without UI: gacha, relationships, studio, art and LoRA queues, database access |
| `src/data/` | Built-in companions, abilities, commissions, banner |
| `src/store/slices/` | Zustand state, one slice per concern |
| `src/core/types/` | Shared types and the chat prompt |
| `src-tauri/src/main.rs` | Commands, migrations, startup |
| `src-tauri/src/ai/client.rs` | Model server client and output constraints |
| `src-tauri/src/ai/comfyui.rs` | ComfyUI client |
| `src-tauri/src/ai/sam2.rs`, `cutout.rs` | Sprite cutout |
| `src-tauri/src/ai/lora_training.rs` | Dataset assembly and training |
| `src-tauri/src/nlp/` | Japanese tokenizer |
| `src-tauri/comfyui/` | Workflows, configs, setup and training scripts |
| `src-tauri/migrations/` | Database schema |

## Commands

| Command | Purpose |
|---|---|
| `send_chat_message` | Send a chat turn and return the structured reply |
| `generate_character_concept` | Invent a companion |
| `generate_flashcards` | Write cards from material |
| `generate_character_look` | Write a new visual design, or apply a change to one |
| `generate_character_image` | Render an image; optional size, cutout, or mask to redraw |
| `assemble_lora_dataset` | Build a training dataset |
| `train_character_lora` | Run the training script, or continue a paused run |
| `pause_lora_training` | Save the running training and free the GPU |
| `lora_training_preflight` | Check that the training script exists |
| `training_gpu_status` | Report free GPU memory, unloading ComfyUI's models if needed |
| `lora_file_exists`, `find_trained_lora` | Look for trained LoRA files |
| `tokenize_japanese_text` | Split Japanese text into words |

## Model output

Replies are constrained while they are generated, so they always parse.
`src-tauri/src/ai/client.rs` defines each shape twice: as a GBNF grammar for
llama-server and as a JSON schema for Ollama.

When changing a shape:

1. Change the grammar and the schema together. A test compares their top-level fields.
2. Keep Japanese script blocked in English-only fields (`english-string`,
   `english_schema`).
3. Run the [live server test](development.md#tests).

## Database

| Table | Contents |
|---|---|
| `app_settings` | Choices made in the Settings tab |
| `user_profile` | Currency, pity counter, abilities |
| `companions` | Owned companions and relationship stats |
| `conversation_logs` | Chat history |
| `decks`, `cards` | Study material and its schedule |
| `review_log`, `focus_log` | Answers and finished focus blocks |
| `srs_registry`, `vocab_dictionary` | No longer used; replaced by `cards` |
| `daily_commissions` | Task progress by date |
| `procedural_characters` | Generated companions |
| `character_art` | Image paths and their source |
| `character_images` | Every generated image, including replaced ones |
| `character_lora_pipeline` | Studio stage, design, training images and LoRA |

Lists and nested values are stored as JSON text. To change the schema, see
[Add a database migration](development.md#add-a-database-migration).

## Constraints

- The app must work offline. Never call a hosted service.
- The backend chooses where files are written. The frontend never passes output paths.
- The webview can only load images from `generated_images/` (`assetProtocol` in
  `tauri.conf.json`).
- Files needed at runtime must be listed in `bundle.resources` in `tauri.conf.json`,
  or installed builds won't have them.
- Keep `#root` at a fixed height with scrolling inside, or the navigation is pushed
  off screen.
