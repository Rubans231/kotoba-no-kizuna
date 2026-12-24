#!/usr/bin/env python3
"""Build src-tauri/resources/jmdict.tsv.gz from jmdict-simplified.

    1. Download jmdict-eng-<version>.json.tgz from
       https://github.com/scriptin/jmdict-simplified/releases and unpack it.
    2. python3 scripts/build-dictionary.py jmdict-eng-<version>.json

One line per way of writing a word, sorted by it (as bytes), so that the app
can look words up by binary search:

    key <TAB> form <TAB> reading <TAB> part of speech <TAB> sense | sense | sense

Within a key the most likely entry comes first. Archaic and rare entries are
left out. JMdict is the property of the EDRDG, under CC BY-SA 4.0; see
src-tauri/resources/README.md.
"""

import gzip
import json
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "src-tauri" / "resources" / "jmdict.tsv.gz"
SKIPPED = {"arch", "obs", "rare", "obsc"}
MAX_SENSES = 3
MAX_GLOSSES = 3
# Longer entries are mostly names of institutions and proverbs; the app looks up words.
MAX_LENGTH = 8

# What a learner needs to know, not all of JMdict's 80 classes.
CLASSES = [
    ("v1", "ichidan verb"), ("v5", "godan verb"), ("vk", "irregular verb"), ("vs-", "suru verb"), ("vz", "ichidan verb"),
    ("adj-i", "i-adjective"), ("adj-na", "na-adjective"), ("adj-no", "no-adjective"), ("adj-pn", "pre-noun"),
    ("adv", "adverb"), ("prt", "particle"), ("aux", "auxiliary"), ("conj", "conjunction"), ("cop", "copula"),
    ("int", "interjection"), ("pn", "pronoun"), ("ctr", "counter"), ("num", "numeral"), ("exp", "expression"),
    ("pref", "prefix"), ("suf", "suffix"), ("n", "noun"),
]


def word_class(tags: list[str]) -> str:
    names = []
    for prefix, name in CLASSES:
        if any(tag.startswith(prefix) if prefix != "n" else tag == "n" or tag.startswith("n-") for tag in tags) and name not in names:
            names.append(name)
    if "vs" in tags:
        names.append("takes suru")
    if "vt" in tags and "vi" not in tags:
        names.append("transitive")
    if "vi" in tags and "vt" not in tags:
        names.append("intransitive")
    return ", ".join(names[:3])


def clean(text: str) -> str:
    return text.replace("\t", " ").replace("\n", " ").replace("|", "/")


def main() -> None:
    words = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))["words"]
    lines: dict[tuple[str, str], int] = {}
    for word in words:
        common = any(k["common"] for k in word["kanji"] + word["kana"])
        if not common and min(len(k["text"]) for k in word["kanji"] or word["kana"]) > MAX_LENGTH:
            continue
        senses = [s for s in word["sense"] if not SKIPPED & set(s["misc"])]
        if not senses:
            continue
        kana = [k for k in word["kana"] if "sk" not in k["tags"] and "ok" not in k["tags"]] or word["kana"][:1]
        kanji = [k for k in word["kanji"] if not {"sK", "oK", "iK"} & set(k["tags"])]
        usually_kana = any("uk" in s["misc"] for s in senses[:1])
        glosses = " | ".join(
            clean("; ".join(g["text"] for g in s["gloss"][:MAX_GLOSSES])) for s in senses[:MAX_SENSES] if s["gloss"]
        )
        tags = [t for s in senses[:1] for t in s["partOfSpeech"]]
        form = kanji[0]["text"] if kanji and not usually_kana else kana[0]["text"]
        rest = f"{word_class(tags)}\t{glosses}"
        for k in kanji:
            reading = next((r["text"] for r in kana if "*" in r["appliesToKanji"] or k["text"] in r["appliesToKanji"]), kana[0]["text"])
            rank = 0 if k["common"] else 2
            lines.setdefault((k["text"], f"{k['text']}\t{reading}\t{rest}"), rank)
        # Rare words are only found by their kanji; by their kana they would bury the common ones.
        for k in kana if common or usually_kana or not kanji else []:
            # A word that is normally written in kanji is a weaker match for its kana.
            rank = (0 if usually_kana or not kanji else 1) + (0 if k["common"] else 2)
            lines.setdefault((k["text"], f"{form}\t{k['text']}\t{rest}"), rank)

    ordered = sorted(lines.items(), key=lambda item: (item[0][0].encode(), item[1]))
    text = "".join(f"{key}\t{entry}\n" for (key, entry), _ in ordered)
    OUT.write_bytes(gzip.compress(text.encode(), 9, mtime=0))
    print(f"{len(ordered)} lines, {len(text.encode()) / 1e6:.1f} MB, {OUT.stat().st_size / 1e6:.1f} MB compressed")


if __name__ == "__main__":
    main()
