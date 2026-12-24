#!/usr/bin/env python3
"""Makes the summon sound effects (src-tauri/sounds/*.wav) from nothing but
maths, so there is nothing to license: plucked strings (Karplus-Strong), a
guitar body and a small room. Everything is in D major, so any two sounds
that meet sound good together, and nothing is harsh to hear a thousand times.

Also writes src/lib/summon/reel.ts: when each tick of the summon reel falls,
so the silhouettes move exactly with the sound.

Run: python3 -I scripts/make-sfx.py   (standard library only; same output every time)"""
import math, random, struct, wave
from pathlib import Path

RATE = 32000
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src-tauri" / "sounds"
REEL_TS = ROOT / "src" / "lib" / "summon" / "reel.ts"

# Notes (Hz), D major and friends.
N = {
    "D2": 73.42, "A2": 110.0, "D3": 146.83, "E3": 164.81, "F#3": 185.0, "G3": 196.0, "A3": 220.0, "B3": 246.94,
    "C#4": 277.18, "D4": 293.66, "E4": 329.63, "F#4": 369.99, "G4": 392.0, "A4": 440.0, "B4": 493.88,
    "C#5": 554.37, "D5": 587.33, "E5": 659.25, "F#5": 739.99, "A5": 880.0, "B5": 987.77, "D6": 1174.66,
    "E6": 1318.51, "F#6": 1479.98, "A6": 1760.0,
}


def silence(dur):
    return [0.0] * int(RATE * dur)


def place(track, out, at, gain=1.0):
    """Adds `track` into `out` at `at` seconds, growing `out` as needed."""
    start = int(at * RATE)
    end = start + len(track)
    if len(out) < end:
        out.extend([0.0] * (end - len(out)))
    for i, s in enumerate(track):
        out[start + i] += s * gain
    return out


def fade_out(out, share=0.4):
    """Lets the last `share` of a note die away smoothly: a string still ringing
    when its buffer ends would otherwise stop with a click."""
    n = len(out)
    fade = max(1, int(n * share))
    for i in range(fade):
        out[n - fade + i] *= 0.5 + 0.5 * math.cos(math.pi * i / fade)
    return out


def pluck(freq, dur=1.2, vol=0.5, bright=0.55, decay=0.9965, pick=0.18, mute=0.0, seed=1):
    """A plucked string. `bright` 0..1 is how much of the pick's attack stays;
    `pick` where along the string it is plucked (removes harmonics, like a real
    pick); `mute` 0..1 is a palm on the strings."""
    rnd = random.Random(seed + int(freq * 10))
    period = RATE / freq
    n = max(2, int(period))
    frac = period - n
    # The allpass that tunes the fractional part of the delay.
    c = (1 - frac) / (1 + frac)
    # The excitation: noise, softened, with the pick position's comb.
    excite = [rnd.uniform(-1, 1) for _ in range(n)]
    soft = 0.0
    for i in range(n):
        soft += (0.25 + 0.75 * bright) * (excite[i] - soft)
        excite[i] = soft
    p = max(1, int(pick * n))
    buf = [excite[i] - 0.7 * excite[i - p] for i in range(n)]
    mean = sum(buf) / n
    buf = [b - mean for b in buf]
    loss = decay * (1 - 0.06 * mute)
    stretch = 0.5 - 0.12 * mute
    out = []
    idx = 0
    ap_x = ap_y = 0.0
    total = int(RATE * dur)
    for i in range(total):
        a = buf[idx]
        b = buf[(idx + 1) % n]
        y = loss * ((1 - stretch) * a + stretch * b)
        # Fractional-delay allpass.
        t = c * y + ap_x - c * ap_y
        ap_x, ap_y = y, t
        buf[idx] = t
        idx = (idx + 1) % n
        out.append(a)
    fade_out(out)
    peak = max(1e-9, max(abs(s) for s in out[: min(total, int(0.05 * RATE))] or [1]))
    return [s / peak * vol for s in out]


def harmonic(freq, dur=1.8, vol=0.3):
    """A natural harmonic: glassy, a bell that rings on."""
    out = []
    for i in range(int(RATE * dur)):
        t = i / RATE
        e = min(1.0, t / 0.004) * math.exp(-t * 2.2)
        s = math.sin(2 * math.pi * freq * t) + 0.18 * math.sin(2 * math.pi * freq * 2 * t) * math.exp(-t * 6)
        out.append(s * e * vol)
    return fade_out(out)


def knock(vol=0.3, dur=0.06, tone=140.0):
    """The guitar's body tapped: a soft, low wooden thump."""
    rnd = random.Random(3)
    out, low = [], 0.0
    for i in range(int(RATE * dur)):
        t = i / RATE
        low += 0.08 * (rnd.uniform(-1, 1) - low)
        out.append((math.sin(2 * math.pi * tone * t) * 0.8 + low * 2) * math.exp(-t * 55) * vol)
    return out


def tick(vol=0.2):
    """A ratchet's click, tiny and dry."""
    rnd = random.Random(11)
    out, last = [], 0.0
    for i in range(int(RATE * 0.006)):
        x = rnd.uniform(-1, 1)
        hp = x - last
        last = x
        out.append(hp * (1 - i / (RATE * 0.006)) * vol)
    return out


def strum(notes, at=0.0, spread=0.018, dur=2.0, vol=0.35, up=False, **kw):
    out = []
    order = list(reversed(notes)) if up else notes
    for k, name in enumerate(order):
        place(pluck(N[name], dur, vol, seed=k + 3, **kw), out, at + k * spread)
    return out


def biquad_bandpass(signal, freq, q, gain):
    w = 2 * math.pi * freq / RATE
    alpha = math.sin(w) / (2 * q)
    b0, b2 = alpha, -alpha
    a0, a1, a2 = 1 + alpha, -2 * math.cos(w), 1 - alpha
    x1 = x2 = y1 = y2 = 0.0
    out = []
    for x in signal:
        y = (b0 * x + b2 * x2 - a1 * y1 - a2 * y2) / a0
        x2, x1 = x1, x
        y2, y1 = y1, y
        out.append(y * gain)
    return out


def body(signal):
    """The wooden box: a few low resonances, the way a guitar warms a string."""
    res = [biquad_bandpass(signal, f, q, g) for f, q, g in ((105, 2.5, 0.55), (210, 3.0, 0.35), (460, 2.0, 0.2))]
    return [s + sum(r[i] for r in res) for i, s in enumerate(signal)]


def room(signal, wet=0.22, size=1.0):
    """A small warm room (Schroeder: four damped combs, two allpasses)."""
    tail = int(RATE * 0.9 * size)
    dry = signal + [0.0] * tail
    combs = []
    for ms, fb in ((29.7, 0.80), (37.1, 0.79), (41.1, 0.78), (43.7, 0.77)):
        d = int(RATE * ms / 1000 * size)
        buf = [0.0] * d
        idx, damp = 0, 0.0
        out = []
        for x in dry:
            y = buf[idx]
            damp += 0.45 * (y - damp)
            buf[idx] = x + damp * fb
            idx = (idx + 1) % d
            out.append(y)
        combs.append(out)
    mixed = [sum(c[i] for c in combs) * 0.25 for i in range(len(dry))]
    for ms in (5.0, 1.7):
        d = int(RATE * ms / 1000)
        buf = [0.0] * d
        idx = 0
        out = []
        for x in mixed:
            b = buf[idx]
            y = -0.7 * x + b
            buf[idx] = x + 0.7 * y
            idx = (idx + 1) % d
            out.append(y)
        mixed = out
    return [d + wet * m for d, m in zip(dry, mixed)]


def finish(samples, wet=0.22, size=1.0, warm=True):
    s = body(samples) if warm else samples
    s = room(s, wet, size) if wet > 0 else s
    # Trim the silence at the end.
    end = len(s)
    while end > 1 and abs(s[end - 1]) < 1e-4:
        end -= 1
    return s[: max(end, 1)]


def save(name, samples, level=0.8):
    peak = max(1e-9, max(abs(s) for s in samples))
    scale = level / peak
    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s * scale)) * 32767)) for s in samples))


# -- Board game
dice = []
for k, name in enumerate(["D3", "A3", "D4", "F#4", "A4"]):
    place(pluck(N[name], 0.25, 0.35, mute=0.85, bright=0.7, seed=k), dice, k * 0.045)
place(harmonic(N["D6"], 0.9, 0.22), dice, 0.26)
save("dice", finish(dice, 0.18), 0.7)
save("step", finish(place(pluck(N["A3"], 0.3, 0.5, mute=0.7, bright=0.35), knock(0.18), 0), 0.12), 0.55)
land = strum(["D4", "A4"], spread=0.03, dur=1.3, vol=0.4)
save("land", finish(place(knock(0.25), land, 0), 0.22), 0.75)
# -- Roulette (kept for the old slides)
spin = []
for k, name in enumerate(["A5", "F#5", "E5", "D5", "B4", "A4", "F#4", "E4", "D4"]):
    place(pluck(N[name], 0.5, 0.3, mute=0.3), spin, k * 0.09)
save("spin", finish(spin, 0.25), 0.65)
save("click", finish(pluck(N["E5"], 0.12, 0.4, mute=1.0, bright=0.8), 0.08, warm=False), 0.5)
pop = place(harmonic(N["A5"], 1.3, 0.35), knock(0.3), 0)
save("pop", finish(place(pluck(N["D3"], 0.8, 0.35, mute=0.5), pop, 0), 0.25), 0.8)
miss = []
for k, name in enumerate(["F#4", "D4", "B3"]):
    place(pluck(N[name], 1.2, 0.3, bright=0.3), miss, k * 0.16)
save("miss", finish(miss, 0.3), 0.6)
# -- Red light, green light
green = place(pluck(N["A4"], 0.7, 0.4, bright=0.6), [], 0)
place(pluck(N["D5"], 1.1, 0.36, bright=0.4), green, 0.11)
save("green", finish(green, 0.22), 0.7)
save("red", finish(strum(["D3", "A3", "D4"], spread=0.008, dur=0.4, vol=0.45, mute=0.9, bright=0.4), 0.15), 0.7)
whistle = place(harmonic(N["D5"], 1.4, 0.3), [], 0)
place(harmonic(N["A5"], 1.4, 0.25), whistle, 0.09)
save("whistle", finish(whistle, 0.3, warm=False), 0.6)
caught = []
for k, name in enumerate(["E4", "D4", "B3", "A3"]):
    place(pluck(N[name], 0.35, 0.35, mute=0.75), caught, k * 0.1)
save("caught", finish(caught, 0.18), 0.65)
save("whoosh", finish(strum(["D3", "A3", "D4", "E4", "F#4", "A4"], spread=0.045, dur=1.4, vol=0.22, bright=0.25, up=True), 0.35, 1.2), 0.6)
# -- Rarity reveals: arpeggios opening into chords, bigger the rarer
r3 = []
for k, name in enumerate(["D4", "F#4", "A4"]):
    place(pluck(N[name], 1.6, 0.32), r3, k * 0.09)
place(harmonic(N["D6"], 1.6, 0.2), r3, 0.3)
save("reveal3", finish(r3, 0.28), 0.72)
r4 = []
for k, name in enumerate(["D4", "F#4", "A4", "C#5", "E5"]):
    place(pluck(N[name], 2.0, 0.3, bright=0.6), r4, k * 0.075)
place(strum(["D3", "A3", "E4", "F#4", "A4"], dur=2.2, vol=0.22), r4, 0.42)
for k, name in enumerate(["A5", "E6"]):
    place(harmonic(N[name], 1.8, 0.16), r4, 0.5 + k * 0.12)
save("reveal4", finish(r4, 0.32, 1.1), 0.78)
r5 = place(pluck(N["D2"], 3.2, 0.4, bright=0.3), [], 0)
place(strum(["D3", "A3", "E4", "F#4", "A4", "C#5"], spread=0.022, dur=3.2, vol=0.3, bright=0.55), r5, 0.0)
for k, name in enumerate(["D5", "E5", "F#5", "A5", "B5", "D6"]):
    place(pluck(N[name], 2.2, 0.22, bright=0.7), r5, 0.45 + k * 0.085)
for k, name in enumerate(["A5", "D6", "F#6", "A6"]):
    place(harmonic(N[name], 2.2, 0.14), r5, 1.05 + k * 0.11)
save("reveal5", finish(r5, 0.36, 1.25), 0.82)
win = []
for k, name in enumerate(["D4", "F#4", "A4", "D5"]):
    place(pluck(N[name], 1.3 if k == 3 else 0.5, 0.33), win, k * 0.085)
save("win", finish(win, 0.25), 0.7)

# -- The summon reel: a tick for each silhouette that goes by, then the stop.
# Spins up, runs, then slows; the fast part plays a little riff, and the slow
# part climbs, note by note, to the stop - that climb is the suspense.
intervals = [0.16, 0.13, 0.105, 0.09] + [0.072] * 14 + [0.1, 0.125, 0.155, 0.19, 0.23, 0.275, 0.325, 0.38]
times = []
t = 0.0
for gap in intervals:
    times.append(round(t, 4))
    t += gap
stop = round(t, 4)
riff = ["D5", "A4", "F#4", "A4"]
climb = ["A4", "B4", "D5", "E5", "F#5", "A5", "B5", "D6"]
reel = []
slow_from = len(intervals) - len(climb)
for k, at in enumerate(times):
    climbing = k >= slow_from
    name = climb[k - slow_from] if climbing else riff[k % len(riff)]
    vol = 0.2 + (0.12 * (k - slow_from) / len(climb) if climbing else 0.0)
    place(pluck(N[name], 0.45 if climbing else 0.22, vol, mute=0.35 if climbing else 0.75, bright=0.75, seed=k), reel, at)
    place(tick(0.1), reel, at)
# The stop: a thump and a chord that rings.
place(knock(0.4, 0.09, 100.0), reel, stop)
place(pluck(N["D2"], 2.4, 0.35, bright=0.3), reel, stop)
place(strum(["D3", "A3", "D4", "F#4", "A4", "D5"], spread=0.012, dur=2.4, vol=0.28, bright=0.65), reel, stop)
save("reel", finish(reel, 0.24), 0.8)

REEL_TS.write_text(
    "// Made by scripts/make-sfx.py with reel.wav: don't edit, run the script.\n"
    "/** When each tick of the summon reel falls (s from its start), and when it stops: the sound and the silhouettes keep to it. */\n"
    f"export const REEL = {{ ticks: [{', '.join(str(x) for x in times)}], stop: {stop} }} as const;\n"
)
print("Made", len(list(OUT.glob("*.wav"))), "sounds in", OUT, "and", REEL_TS.relative_to(ROOT))
