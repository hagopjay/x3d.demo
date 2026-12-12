"""Synthesise Resonance's drum and effect samples (no recordings: every sample is maths, so the demo has no licence
questions). Writes 16-bit mono WAVs into site/audio/ and the inline arrays (hat, plate IR) into tools/inline.json."""
import json, os, wave, sys
import numpy as np

OUT = sys.argv[1]
SR = 44100
rng = np.random.default_rng(7)

def t(sec, sr=SR): return np.arange(int(sec * sr)) / sr

def write(name, x, sr=SR):
    x = np.asarray(x, dtype=np.float64)
    x = x / max(1e-9, np.max(np.abs(x))) * 0.95
    with wave.open(os.path.join(OUT, name), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((x * 32767).astype("<i2").tobytes())

def onepole_lp(x, a):
    y = np.zeros_like(x); s = 0.0
    for i, v in enumerate(x): s += a * (v - s); y[i] = s
    return y

def hp(x, a): return x - onepole_lp(x, a)

# Kick: pitch-swept sine (150 -> 42 Hz) with a click and a soft clip.
tt = t(0.55)
f = 42 + 110 * np.exp(-tt * 28)
ph = 2 * np.pi * np.cumsum(f) / SR
kick = np.sin(ph) * np.exp(-tt * 6.5)
kick[:220] += rng.standard_normal(220) * np.exp(-np.arange(220) / 30) * 0.5
write("kick.wav", np.tanh(kick * 2.2))

# Snare: two tones plus band-passed noise.
tt = t(0.32)
tone = (np.sin(2 * np.pi * 185 * tt) + 0.6 * np.sin(2 * np.pi * 330 * tt)) * np.exp(-tt * 22)
noise = hp(onepole_lp(rng.standard_normal(len(tt)), 0.55), 0.06) * np.exp(-tt * 13)
write("snare.wav", tone * 0.7 + noise * 1.1)

# Clap: three quick noise bursts and a tail.
tt = t(0.4)
env = np.zeros_like(tt)
for k, d in enumerate([0.0, 0.011, 0.022]):
    m = tt >= d; env[m] += np.exp(-(tt[m] - d) * 180) * (1 if k < 2 else 1.4)
env += np.exp(-np.maximum(0, tt - 0.022) * 14) * 0.35 * (tt >= 0.022)
clap = hp(onepole_lp(rng.standard_normal(len(tt)), 0.4), 0.12) * env
write("clap.wav", clap)

# Crash: long bright noise with shimmering partials.
tt = t(2.6)
crash = hp(rng.standard_normal(len(tt)), 0.35) * np.exp(-tt * 1.7)
for fr in [3150, 4720, 5960, 7310, 8890]:
    crash += 0.08 * np.sin(2 * np.pi * fr * tt + rng.uniform(0, 6)) * np.exp(-tt * 2.2)
write("crash.wav", crash)

# Riser: 4 s of noise swept up through a resonant band, getting louder.
tt = t(4.0)
x = rng.standard_normal(len(tt)); y = np.zeros_like(x); lo = bp = 0.0
for i in range(len(x)):
    fc = 200 * (40 ** (tt[i] / 4.0)); g = 2 * np.sin(np.pi * min(fc, 15000) / SR); q = 0.18
    hi = x[i] - lo - q * bp; bp += g * hi; lo += g * bp; y[i] = bp
write("riser.wav", y * (tt / 4.0) ** 2)

# Bell for the legacy Sound node: inharmonic partials of a struck bell on D5.
tt = t(5.0)
base = 587.33
bell = sum(a * np.sin(2 * np.pi * base * r * tt) * np.exp(-tt * d)
           for r, a, d in [(0.5, 0.6, 0.6), (1.0, 1.0, 0.9), (1.19, 0.5, 1.3), (1.5, 0.35, 1.6), (2.0, 0.4, 2.0), (2.74, 0.25, 2.8), (3.76, 0.12, 3.5)])
write("bell.wav", bell)

# Inline arrays: a closed hi-hat (BufferAudioSource buffer, 22.05 kHz) and a plate impulse (Convolver buffer).
HS = 22050
tt = t(0.06, HS)
hat = hp(rng.standard_normal(len(tt)), 0.5) * np.exp(-tt * 70)
hat = hat / np.max(np.abs(hat)) * 0.9
n = 4800  # 0.1 s at 48 kHz: a short bright plate for the lead
ti = np.arange(n) / 48000
ir = rng.standard_normal(n) * np.exp(-ti * 32)
ir[0] = 0
ir = ir / np.sqrt(np.sum(ir ** 2)) * 0.9
json.dump({"hat": [round(float(v), 3) for v in hat], "hat_rate": HS,
           "plate": [round(float(v), 3) for v in ir]}, open(os.path.join(os.path.dirname(__file__), "inline.json"), "w"))
print("ok", len(hat), len(ir))
