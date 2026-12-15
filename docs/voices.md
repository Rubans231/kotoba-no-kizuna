# Voices

Companions and the headmaster can speak, each in a voice and manner of their own. Cards
can be heard too. You can speak to them, too, or hold a whole conversation by voice.
Everything is made and recognized on your computer.

## Install

```bash
./scripts/install-voice.sh
```

It downloads 2.8 GB into the [data folder](configuration.md#file-locations):

| | What | Licence |
|---|---|---|
| Voices | [Qwen3-TTS 1.7B CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice), 6-bit | Apache-2.0 |
| Speech recognition | [Qwen3-ASR 0.6B](https://huggingface.co/Qwen/Qwen3-ASR-0.6B), 8-bit | Apache-2.0 |
| Program | [speech.cpp](https://github.com/nyosegawa/speech.cpp) 0.18.1 | MIT |

All are pinned to a version and checked against their SHA-256. Restart the app afterwards.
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

## Speak to them

Two buttons next to **Send**, once speech recognition is installed:

| Button | What it does |
|---|---|
| Microphone | Speak, press it again, and what you said lands in the message box to check or change |
| Waves | A conversation: what you say is sent when you pause, and the answers are spoken. Press it again, or Escape, to end it |

Speak Japanese, English or both: recognition tells them apart, also within one sentence. If
it mistakes a short phrase for another language, set the language you speak in
**Settings > Voices**.

While a companion speaks, the conversation doesn't listen, so that it doesn't hear her
through your speakers. Wait for her to finish, or use headphones.

Recognition is a second speech.cpp server with its own model, started and stopped like
the others. It needs about 1 GB of memory, and is quick enough on the processor alone:
about half a second for a sentence.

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

For speech recognition, set `HEARING_BASE_URL` to any server with OpenAI's
`POST /v1/audio/transcriptions` that answers `{"text": ...}`.

| Variable | Default |
|---|---|
| `VOICE_BASE_URL` | `http://127.0.0.1:8190` |
| `HEARING_BASE_URL` | `http://127.0.0.1:8196` |
| `SPEECH_BIN` | `engines/speech/speech` in the data folder |
| `VOICE_MODEL` | the voice model above, in the same folder |
| `HEARING_MODEL` | the recognition model above, in the same folder |
