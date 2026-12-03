#!/usr/bin/env python3
"""Procedural upbeat-electronica bed for the Mingbai tour video.

124 BPM, Am-F-C-G, structured to the video's scene boundaries:
  intro (title) -> drums in (stats) -> full groove (reading/lens/modes/cloze)
  -> breakdown (talk) -> build + full (chart) -> outro (close).
Writes video/public/track.wav (44.1 kHz stereo 16-bit).
"""
import numpy as np
import wave
import os

SR = 44100
BPM = 124.0
BEAT = 60.0 / BPM            # 0.4839 s
BAR = 4 * BEAT               # 1.9355 s
N_BARS = 54                  # ~104.5 s, a touch past the 100.6 s video
DUR = N_BARS * BAR
N = int(DUR * SR)
t_all = np.arange(N) / SR

rng = np.random.default_rng(7)

# ── helpers ──────────────────────────────────────────────

def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)

def env_exp(n, decay):
    return np.exp(-np.arange(n) / (decay * SR))

def place(buf, sig, at):
    i = int(at * SR)
    j = min(N, i + len(sig))
    if i < N:
        buf[i:j] += sig[: j - i]

def lowpass(x, passes=2, width=24):
    """Cheap LP: repeated box smoothing (width in samples)."""
    k = np.ones(width) / width
    for _ in range(passes):
        x = np.convolve(x, k, mode="same")
    return x

def highpass(x):
    return np.diff(x, prepend=0.0)

def softclip(x, drive=1.0):
    return np.tanh(x * drive)

# ── timeline (bars) ──────────────────────────────────────
# scene seconds: title 0-3.9 | stats -8.9 | routes, layering, library (6 scenes) -55.3 |
# reading -68.6 | lens -74.3 | modes -81.9 | talk -89.3 | chart -96.3 | close -100.6
INTRO_END = 2        # drums in at bar 2 (~3.9 s, stats)
BASS_IN = 5          # full groove at ~9.7 s (study mode)
BREAKS = [(28, 29), (42, 44)]   # one-bar drop into reading (~55 s); two bars under talk (~82 s)
FULL_END = 49        # outro from ~94.8 s (close)

def in_break(b):
    return any(a <= b < z for a, z in BREAKS)

def bar_t(b):
    return b * BAR

# chord loop: Am F C G (one chord per bar)
CHORDS = [
    [57, 60, 64, 69],   # Am
    [53, 57, 60, 65],   # F
    [48, 52, 55, 60],   # C  (lower voicing for movement)
    [55, 59, 62, 67],   # G
]
BASS_ROOTS = [33, 29, 24, 31]  # A1 F1 C1 G1

def chord_of_bar(b):
    return CHORDS[b % 4], BASS_ROOTS[b % 4]

# ── drum synthesis ───────────────────────────────────────

def kick():
    n = int(0.28 * SR)
    tt = np.arange(n) / SR
    f = 150 * np.exp(-tt * 26) + 48
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * env_exp(n, 0.12)
    click = highpass(rng.standard_normal(int(0.006 * SR))) * 0.5
    out = body * 1.0
    out[: len(click)] += click * env_exp(len(click), 0.004)
    return softclip(out * 1.4) * 0.9

def hat(open_=False):
    n = int((0.26 if open_ else 0.055) * SR)
    x = highpass(rng.standard_normal(n)) * env_exp(n, 0.09 if open_ else 0.016)
    return x * (0.5 if open_ else 0.42)

def clap():
    n = int(0.22 * SR)
    x = np.zeros(n)
    for d in (0.0, 0.012, 0.026):
        burst = highpass(rng.standard_normal(n)) * env_exp(n, 0.035)
        place_i = int(d * SR)
        x[place_i:] += burst[: n - place_i]
    return lowpass(x, 1, 6) * 0.6

def riser(dur):
    n = int(dur * SR)
    tt = np.arange(n) / n
    noise = highpass(rng.standard_normal(n))
    return noise * (tt ** 2.4) * 0.5

# ── voices ───────────────────────────────────────────────

def saw(freq, n, detune=0.0):
    ph = (np.arange(n) * (freq * (1 + detune)) / SR) % 1.0
    return 2 * ph - 1

def pluck(freq, dur, bright=0.5):
    n = int(dur * SR)
    x = 0.6 * saw(freq, n) + 0.4 * np.sign(saw(freq, n, 0.002))
    x = lowpass(x, 1, max(4, int(26 - bright * 20)))
    return x * env_exp(n, 0.09 + 0.05 * bright)

KICK = kick()
HAT_C = hat()
HAT_O = hat(True)
CLAP = clap()

# ── buffers ──────────────────────────────────────────────
drums = np.zeros(N)
bass = np.zeros(N)
pads = np.zeros(N)
arp = np.zeros(N)
fx = np.zeros(N)

kick_times = []

for b in range(N_BARS):
    t0 = bar_t(b)
    ch, root = chord_of_bar(b)
    drums_on = INTRO_END <= b < FULL_END and not in_break(b)
    groove = BASS_IN <= b < FULL_END and not in_break(b)

    # kick: four on the floor
    if drums_on:
        for k in range(4):
            place(drums, KICK, t0 + k * BEAT)
            kick_times.append(t0 + k * BEAT)
        # hats: offbeat 8ths + 16th ghosts
        for k in range(4):
            place(drums, HAT_C, t0 + k * BEAT + BEAT / 2)
            if k in (1, 3):
                place(drums, HAT_C * 0.5, t0 + k * BEAT + 3 * BEAT / 4)
        if b >= BASS_IN:
            place(drums, CLAP, t0 + 1 * BEAT)
            place(drums, CLAP, t0 + 3 * BEAT)
        if b % 4 == 3:
            place(drums, HAT_O, t0 + 3 * BEAT + BEAT / 2)

    # bass: driving 8ths, octave bounce
    if groove:
        for k in range(8):
            f = midi(root + (12 if k % 4 == 2 else 0))
            dur = BEAT / 2 * 0.92
            n = int(dur * SR)
            x = saw(f, n) + 0.5 * saw(f, n, 0.004)
            x = lowpass(x, 2, 30)
            x *= env_exp(n, 0.3)
            a = int(0.004 * SR)
            x[:a] *= np.linspace(0, 1, a)
            place(bass, x * 0.6, t0 + k * BEAT / 2)

    # pads: detuned saw chord, whole bar
    n = int(BAR * 1.05 * SR)
    pad = np.zeros(n)
    for m in ch:
        f = midi(m)
        pad += saw(f, n, 0.004) + saw(f, n, -0.004)
    pad = lowpass(pad, 3, 56) / len(ch)
    a = int(0.12 * SR)
    pad[:a] *= np.linspace(0, 1, a)
    pad[-a:] *= np.linspace(1, 0, a)
    pad_gain = 0.34 if (b < BASS_IN or in_break(b) or b >= FULL_END) else 0.22
    place(pads, pad * pad_gain, t0)

    # arp: 16th pattern over the chord, skip in outro's last bar
    if b < N_BARS - 1:
        pat = [0, 1, 2, 3, 2, 1, 2, 3, 0, 2, 1, 3, 2, 1, 2, 3]
        bright = 0.3 if b < INTRO_END else (0.75 if groove else 0.5)
        for k in range(16):
            m = ch[pat[k] % len(ch)] + 12
            if b >= BASS_IN and k % 8 == 7:
                m += 12  # sparkle
            x = pluck(midi(m), BEAT / 4 * 1.8, bright)
            vel = 0.30 if k % 4 == 0 else 0.20
            if b < INTRO_END:
                vel *= 0.8
            place(arp, x * vel, t0 + k * BEAT / 4)

# risers into groove, out of breakdown, and into final section
for rb in (BASS_IN, BREAKS[0][1], BREAKS[1][1], FULL_END - 4):
    r = riser(2 * BAR)
    place(fx, r * 0.5, bar_t(rb) - 2 * BAR)

# downbeat impact at groove entry and post-break
def boom():
    n = int(0.8 * SR)
    tt = np.arange(n) / SR
    f = 90 * np.exp(-tt * 8) + 40
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env_exp(n, 0.35) * 0.8

place(fx, boom(), bar_t(BASS_IN))
place(fx, boom(), bar_t(BREAKS[0][1]))
place(fx, boom(), bar_t(BREAKS[1][1]))

# ── arp delay (dotted-8th echo) ──────────────────────────
d = int(BEAT * 0.75 * SR)
echo = np.zeros(N)
sig = arp.copy()
for rep in range(3):
    sig = np.concatenate([np.zeros(d), sig[:-d]]) * 0.38
    echo += sig
arp = arp + echo

# ── sidechain pump on pads + bass ────────────────────────
duck = np.ones(N)
dk_n = int(0.30 * SR)
dk = 1 - 0.65 * env_exp(dk_n, 0.09)
for kt in kick_times:
    i = int(kt * SR)
    j = min(N, i + dk_n)
    duck[i:j] = np.minimum(duck[i:j], dk[: j - i])
pads *= duck
bass *= duck
arp *= 0.5 + 0.5 * duck  # lighter pump

# ── mix ──────────────────────────────────────────────────
mixL = drums * 0.9 + bass * 0.85 + pads * 1.0 + arp * 0.9 + fx * 0.8
mixR = mixL.copy()

# stereo width: slightly delayed/different pads+arp on the right
shift = int(0.011 * SR)
mixR[shift:] += (pads[:-shift] * 0.22 + arp[:-shift] * 0.18)
mixL[shift:] += (pads[:-shift] * 0.10 - arp[:-shift] * 0.06)

def master(x):
    x = softclip(x * 0.9, 1.1)
    return x / np.max(np.abs(x)) * 0.89

mixL, mixR = master(mixL), master(mixR)

# global fades: quick in, musical out over the close
fin = int(0.4 * SR)
mixL[:fin] *= np.linspace(0, 1, fin)
mixR[:fin] *= np.linspace(0, 1, fin)
fout = int(3.4 * SR)
mixL[-fout:] *= np.linspace(1, 0, fout) ** 1.5
mixR[-fout:] *= np.linspace(1, 0, fout) ** 1.5

out = np.stack([mixL, mixR], axis=1)
pcm = (out * 32767).astype(np.int16)

dest = os.path.join(os.path.dirname(__file__), "..", "public", "track.wav")
with wave.open(dest, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())

print(f"track.wav: {DUR:.1f}s, peak {np.max(np.abs(out)):.2f}, "
      f"rms {np.sqrt(np.mean(out**2)):.3f}")
