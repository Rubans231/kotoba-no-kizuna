#!/usr/bin/env python3
"""Makes the summon sound effects (src-tauri/sounds/*.wav) from nothing but
maths, so there is nothing to license: sine tones, noise and envelopes.
Run: python3 -I scripts/make-sfx.py   (standard library only; same output every time)"""
import math, random, struct, wave
from pathlib import Path

RATE = 22050
OUT = Path(__file__).resolve().parent.parent / "src-tauri" / "sounds"

def env(i, n, attack=0.005, release=0.3):
    t = i / RATE
    length = n / RATE
    a = min(1.0, t / attack) if attack > 0 else 1.0
    r = min(1.0, max(0.0, (length - t) / (length * release))) if release > 0 else 1.0
    return a * r

def tone(freq, dur, vol=0.5, shape="sine", attack=0.005, release=0.5, slide=0.0, vibrato=0.0):
    n = int(RATE * dur)
    out, phase = [], 0.0
    for i in range(n):
        f = freq + slide * (i / n) + (vibrato * math.sin(2 * math.pi * 6 * i / RATE) if vibrato else 0)
        phase += 2 * math.pi * f / RATE
        if shape == "sine":
            s = math.sin(phase)
        elif shape == "square":
            s = 1.0 if math.sin(phase) >= 0 else -1.0
            s *= 0.6
        elif shape == "saw":
            s = (phase / math.pi) % 2 - 1
            s *= 0.6
        else:
            s = math.sin(phase) + 0.4 * math.sin(2 * phase) + 0.2 * math.sin(3 * phase)
            s *= 0.6
        out.append(s * vol * env(i, n, attack, release))
    return out

def noise(dur, vol=0.5, attack=0.001, release=0.9, lowpass=0.0):
    rnd = random.Random(7)
    n = int(RATE * dur)
    out, last = [], 0.0
    for i in range(n):
        x = rnd.uniform(-1, 1)
        if lowpass:
            last += lowpass * (x - last)
            x = last
        out.append(x * vol * env(i, n, attack, release))
    return out

def silence(dur):
    return [0.0] * int(RATE * dur)

def mix(*tracks):
    n = max(len(t) for t in tracks)
    return [sum(t[i] for t in tracks if i < len(t)) for i in range(n)]

def seq(*parts):
    out = []
    for p in parts:
        out += p
    return out

def at(track, delay):
    return silence(delay) + track

def save(name, samples):
    peak = max(1e-9, max(abs(s) for s in samples))
    scale = min(1.0, 0.9 / peak)
    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s * scale)) * 32767)) for s in samples))

# -- Board game
save("dice", seq(*[at(noise(0.03, 0.6, lowpass=0.5), 0) + silence(0.05 + 0.01 * k) for k in range(8)]))
save("step", mix(tone(180, 0.09, 0.7, release=0.9, slide=-60), noise(0.04, 0.25, lowpass=0.3)))
save("land", mix(tone(90, 0.25, 0.8, release=0.95, slide=-40), noise(0.06, 0.3, lowpass=0.2)))
# -- Roulette
save("spin", seq(*[tone(900 - 25 * k, 0.012, 0.5, "square", release=0.9) + silence(0.02 + 0.006 * k) for k in range(26)]))
save("click", seq(tone(1800, 0.01, 0.6, "square", release=0.9), silence(0.02), noise(0.025, 0.3, lowpass=0.6)))
save("pop", mix(tone(140, 0.35, 0.9, release=0.95, slide=-90), noise(0.18, 0.7, release=0.95, lowpass=0.35)))
save("miss", seq(tone(330, 0.18, 0.45, "tri"), tone(294, 0.18, 0.45, "tri"), tone(262, 0.18, 0.45, "tri"), tone(196, 0.45, 0.45, "tri", slide=-20, vibrato=4)))
# -- Red light, green light
save("green", seq(tone(660, 0.1, 0.5, "tri"), tone(880, 0.22, 0.5, "tri")))
save("red", mix(tone(220, 0.5, 0.45, "saw", release=0.4), tone(233, 0.5, 0.35, "saw", release=0.4)))
save("whistle", tone(2100, 0.5, 0.35, "sine", attack=0.03, release=0.5, vibrato=60))
save("caught", seq(tone(880, 0.07, 0.6, "square"), silence(0.04), tone(880, 0.07, 0.6, "square"), silence(0.04), tone(440, 0.4, 0.6, "saw", slide=-200)))
save("whoosh", noise(0.5, 0.5, attack=0.25, release=0.55, lowpass=0.12))
# -- Rarity reveals
save("reveal3", seq(*[at(tone(1568 * (1.0 + 0.0 * k), 0.12, 0.3, release=0.9), 0) for k in range(1)]) + mix(tone(1319, 0.5, 0.3, release=0.9), tone(1760, 0.5, 0.25, release=0.9)))
notes4 = [523, 659, 784, 1047]
save("reveal4", mix(seq(*[tone(f, 0.11, 0.4, "tri", release=0.6) for f in notes4]) + tone(1047, 0.6, 0.4, "tri", release=0.9), at(noise(0.8, 0.1, attack=0.3, release=0.7, lowpass=0.9), 0.1)))
chord5 = [523, 659, 784, 1047, 1319]
rise = tone(300, 0.7, 0.3, "sine", release=0.2, slide=1500)
fan = seq(*[tone(f, 0.12, 0.45, "tri", release=0.5) for f in chord5]) + mix(*[tone(f, 1.1, 0.35, "tri", attack=0.01, release=0.95, vibrato=3) for f in (523, 659, 784, 1047)])
save("reveal5", seq(rise, fan))
save("win", seq(tone(523, 0.1, 0.4, "tri"), tone(659, 0.1, 0.4, "tri"), tone(784, 0.3, 0.4, "tri", release=0.9)))
print("Made", len(list(OUT.glob("*.wav"))), "sounds in", OUT)
