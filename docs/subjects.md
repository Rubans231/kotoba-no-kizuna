# Subjects and the headmaster

A subject is something you learn: Japanese, optics, an exam. Each has its own deck, material
and times, and its own chat with every companion.

## Plan a subject

Open **Headmaster** and tell him what you want to learn. He asks about your goal, your level
and what to stick to, then proposes a plan. **Create it** makes the subject and its deck. You can
also create one by hand on the **Subjects** page, and change everything there.

He answers questions about the past too: what you learned, when and from whom, what you keep
forgetting. He can propose flashcards and material. Nothing is created without your click.

While the active subject is a language, he speaks it to you at its level, with the English as
the message's translation (the button under it).

## Material

On a subject's page, add PDFs, text files, pasted text, web pages or YouTube videos (as their
transcripts). When you chat, the passages that fit your message are given to the companion,
who names the source. The same material can be turned into cards under **Add → Generate**.

Scanned PDFs have no text and can't be read.

## Times

Give a subject times of day, and it becomes the active one then: in the chat, on the home page
and under Add. You can pick another at any time; that lasts until the next change. While you are
in a chat or a session, the app asks instead of switching.

## Companions in other subjects

Companions keep their personality and teach in their own way:

| Companion | Approach |
|---|---|
| Aoi (professor) | Builds it up from first principles |
| Rin (big sister) | Everyday comparisons |
| Yui (detective) | Clues and puzzles first, then the answer |
| Sora (idol) | Headlines, then a quick question |
| Historians | The story behind it |

The bond with a companion is shared by all subjects. Defined in `src/data/teachingStyles.ts`.

## In the chat

| | |
|---|---|
| Reply | Hover over a message and press the arrow |
| Select text | Explain it, quote it, or add it to the deck |
| Explained text | Is underlined with dots; hover to read it again |
| Globe | Look it up on the internet before answering. Only when the internet is allowed |
| Words | Sets the words apart. In Japanese, coloured by kind, with the meaning from the dictionary on hover |
| Furigana (Japanese) | Readings over kanji |

**Words** and **Furigana** are off at first. **Settings → Chat** removes the switches.

### Your mistakes, put right

When you get something wrong, the companion puts it right, in her reply and in a box under your
message: your words struck through, the right version, and why. Each one also becomes a card
in the subject's deck, tagged `correction`, so you practise it later:

- **A language**: mistakes of grammar or wording in what you wrote in that language (not your
  English). The card: *Say it better: your sentence* → the natural sentence.
- **Any other subject**: a definition, fact or idea you mixed up. The card: *Put it right:
  what you said* → the correct statement.

At most two per message, the ones that matter most. Nothing for messages without mistakes.

Once you get one right on your own, in a sentence of yours where the old mistake would have
been, its card leaves the deck, and a green box under your message says so. Repeating her
correction right after she made it doesn't count. She's told of your newest 8 mistakes still in
the deck.

## Internet

Off by default. **Settings → Network** allows web search, web pages and YouTube.

- The model stays on your computer. What is sent: search words, and requests for pages.
- The model can only open links that came up in a search or that you wrote, and never
  addresses in your own network.
- **Search with** (Settings → Network):
  - **Exa** (default): a search API made for AI that sends back the sentences that matter on
    each page, which suits small models. Get a key at [exa.ai](https://exa.ai) (a free
    allowance, then paid) and paste it in. Without a key, searches go to DuckDuckGo. If Exa is out
    of allowance, busy or down, that search goes to DuckDuckGo instead; a wrong key is reported.
    The key is saved with your other settings in the app's database on this computer.
  - **Own SearXNG server**: free and private, but you run it yourself. Enter its address; its
    `settings.yml` must allow the `json` format (`search: formats: [html, json]`) and, for a
    server only on this computer, `server: limiter: false`.
  - **DuckDuckGo**: nothing to set up, but it refuses many searches in a row for a few minutes.
- **Extra tools (MCP)**, off by default: the tools of [MCP](https://modelcontextprotocol.io)
  servers are offered to the model next to the built-in ones. A server is a web address
  (Streamable HTTP; the older SSE-only servers are not supported) with optional headers for a
  key, or a command started on this computer (stdio), like `npx -y some-mcp-server`, with
  optional environment variables. **Connect and list its tools** shows what it offers, how much of
  the model's context they take, and lets you switch tools off.
  Meant for larger models: small ones such as Gemma E4B pick the wrong tool, make up arguments or
  go round in circles more often with extra tools, and every tool's description is sent with every
  look-up. Start with one server and few tools. A command server runs with your permissions: only
  add ones you trust.
- YouTube needs [yt-dlp](https://github.com/yt-dlp/yt-dlp).

Looking things up needs room: start llama-server with `-c 16384` if your memory allows, and at
least `-c 8192`. With 4096, only short extracts fit.

## How it works

`src/lib/harness/` is a small loop around the model: it offers tools, runs what the model asks
for, and returns the results until there is an answer.

| File | Role |
|---|---|
| `harness/loop.ts` | The loop. Keeps inside the context, stops repeated calls, understands calls written as text, and lets an answer be corrected once |
| `harness/webTools.ts` | Search, pages and videos |
| `headmaster.ts` | His tools, and what he is reminded of |
| `chat.ts` | Companions: material and lookups first, then a reply in a fixed shape |
| `text/passages.ts` | Finds passages by keywords (BM25) |
| `src-tauri/src/net/` | The only code that goes online. Checks the setting and every address |

To add a tool, write a `Tool` with a description, parameters and a `run` function. Tools that
change something return a proposal instead.

## Chats with the headmaster

**New chat** (header of the Headmaster page, or `Alt+N`) starts over with nothing said so far, e.g. for a new subject. It does nothing if the open chat is empty. The old chat is kept: **Chats** lists them all (the latest first), to open one and carry on with everything said in it, rename it or delete it for good.

In a new chat he also goes by what you told him in the latest four earlier ones (a few of your own messages from each, about 6% of the model's context) for what you want and how you like to learn, and `search_learned` looks through them. He is told not to carry on their topics unless asked. Chats are conversations `headmaster` (the first) and `headmaster:<id>` (`src/lib/headmasterChats.ts`); the open one and the names are in the `headmaster` setting.

