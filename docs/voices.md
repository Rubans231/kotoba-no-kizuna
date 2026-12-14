# Voices

Companions and the headmaster can speak, each in a voice and manner of their own. Cards
can be heard too. Everything is made on your computer.

## Install

```bash
./scripts/install-voice.sh
```

It downloads 1.9 GB into the [data folder](configuration.md#file-locations):

| | What | Licence |
|---|---|---|
| Model | [Qwen3-TTS 1.7B CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice), 6-bit | Apache-2.0 |
| Program | [speech.cpp](https://github.com/nyosegawa/speech.cpp) 0.18.0 | MIT |

Both are pinned to a version and checked against their SHA-256. Restart the app afterwards.
On Linux without a graphics card, add `--cpu`.

The app starts the program when something is to be spoken and stops it after 5 minutes
without use ([Engines](configuration.md#engines-started-by-the-app)). It takes about 2 GB
of graphics memory, so it fits next to a small language model on a 12 GB card.

## Use

| Where | What |
|---|---|
| Any message from a companion | The speaker button. Press it again to stop |
| **Voice** switch above a chat | Speaks replies as they arrive, in the chat that is open. Off at first |
| Flashcards | The speaker button, or `r` |
| **Settings > Voices** | Volume, and the voice and manner of each character, with a sample |

Cards are spoken by a native speaker where the model has one (Japanese, Chinese, Korean,
English), and Japanese cards by their reading.

## How it sounds

Three things decide it:

1. **The speaker.** The model has nine. Only Ono Anna is a native speaker of Japanese; the
   others may have an accent in it. Choose by ear.
2. **The character's manner**, such as "Loud, cheeky and full of energy". Write what you
   like in Settings.
3. **The moment.** With each reply, the companion writes a direction for how it is said,
   such as "delighted, almost laughing".

The first sentence is spoken as soon as it is ready, while the next ones are made.

## Another server

Set `VOICE_BASE_URL` to any server with the same API (`POST /v1/audio/speech` with
`language`, `instructions` and `seed`, WAV answers, and the speakers of Qwen3-TTS).

| Variable | Default |
|---|---|
| `VOICE_BASE_URL` | `http://127.0.0.1:8190` |
| `SPEECH_BIN` | `engines/speech/speech` in the data folder |
| `VOICE_MODEL` | the model above, in the same folder |
