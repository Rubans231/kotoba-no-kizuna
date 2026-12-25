# Voices

Companions and the headmaster can speak, each in a voice and manner of their own. Cards
can be heard too. You can speak to them, too, or hold a whole conversation by voice.
Everything is made and recognized on your computer.

## Install

```bash
./scripts/install-voice.sh
```

It downloads 3.2 GB into the [data folder](configuration.md#file-locations):

| | What | Licence |
|---|---|---|
| Voices | [Qwen3-TTS 1.7B CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice), 6-bit | Apache-2.0 |
| Speech recognition | [Cohere Transcribe 2.0](https://huggingface.co/CohereLabs/cohere-transcribe-2.0), 4-bit | Apache-2.0 |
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

Speak Japanese, English or one after the other. Each message is recognized in the language
you speak; set it in **Settings > Voices** if you only speak one.

A Japanese word in the middle of an English sentence ("How do you say library?
としょかん?") is the hard case: every model tried spells it in Latin letters or hears a
similar English word. The companion is told that the message was spoken, and reads it as
what you most likely said, knowing the conversation.

Her lips follow her voice, and her face changes with each reply: see
[Faces and lip-sync](art-and-lora.md#faces-and-lip-sync).

### Interrupting

With speakers, the conversation doesn't listen while a companion talks, or the microphone
would hear her. With **headphones**, turn on **I use headphones** in Settings > Voices, or
the switch next to the status while you talk: she keeps listening, and stops as soon as you
talk over her for a moment, as in a real conversation.

### Murmurs while listening

She shows she's listening the way a person does: an "mhm", "うん" or "I see" of her own.

- **When you finish speaking**, while your words are written down and she thinks of her
  answer. A thinking "hmm" after you answer her question, an interested "へえ" after you've
  told her something, a "yeah" after a shorter reply. Nothing after a quick yes or no.
- **At pauses while you talk**, with headphones only: without them the microphone would hear
  her over you. Talking on over her "mhm" doesn't stop her, as it would with a real reply.

Each companion writes her own, in her personality and in the subject's language (aizuchi for
Japanese), once for each companion you talk with. They're voiced in the background, so they
play at once. Never the same one twice in a row, and never two within a few seconds.
**Settings > Voices > Murmurs while listening**: Off, Now and then, Normal or Often.

Without headphones, the microphone ignores what it hears while she murmurs after you finish,
as it does while she speaks: if you go on talking right away, the first moment may be lost.

### Models

Recognition is a second speech.cpp server, started and stopped like the others, and always
on the processor, so it never takes memory on the graphics card. Measured on 18 clips of
native and English-accented Japanese, English and both mixed, on the processor:

| Model | Wrong characters | Learner's Japanese | Time for a sentence |
|---|---|---|---|
| Cohere Transcribe 2.0, 1.2 GB (Medium and up) | 14% | 12% | 0.23 s |
| Cohere Transcribe 2.0 nano, 0.4 GB (Low) | 17% | 21% | 0.09 s |
| Qwen3-ASR 1.7B | 15% | 21% | 0.68 s |
| Qwen3-ASR 0.6B | 16% | 21% | 0.36 s |

Cohere Transcribe knows 14 languages: Arabic, Chinese, Dutch, English, French, German,
Greek, Italian, Japanese, Korean, Polish, Portuguese, Spanish and Vietnamese. For a subject
in another language, choose Qwen3-ASR in Settings > Models, which knows 30. Qwen3-ASR
sometimes takes a short Japanese phrase for Chinese; the app then recognizes it again in
the lesson's language.

## How it sounds

Three things decide it:

1. **The speaker.** The model has nine. Only Ono Anna is a native speaker of Japanese; the
   others may have an accent in it. Choose by ear.
2. **The character's manner**, such as "Loud, cheeky and full of energy". Write what you
   like in Settings.
3. **The moment.** With each reply, the companion writes a direction for how it is said,
   such as "delighted, almost laughing".
4. **The conversation.** In a language lesson, and for cards, speech is a little slower and
   every word clear. Anywhere else it is at a natural pace, also when the moment asks for
   slow.

The first sentence is spoken as soon as it is ready, while the next ones are made.

The voice model sometimes babbles, says a sentence twice or draws a word out: about one
line in eight when measured. Each line therefore has a time limit from its length, and a
line that runs over is made again, differently, up to three times.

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
