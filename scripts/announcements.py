"""Makes the station announcements (public/audio/next-*.mp3 and welcome.mp3).

The wording is the TTC's: "The next station is, Art. Art station." The voice is Kokoro (Apache 2.0), a computer
voice, not a copy of the TTC's announcer. It is then matched to the real TTC recordings in public/audio: same
loudness, most of the same tone, and the short echo of a subway car.

  python3 -m venv v && v/bin/pip install kokoro-onnx soundfile scipy
  # model files: github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
  v/bin/python scripts/announcements.py <folder with kokoro-v1.0.onnx and voices-v1.0.bin>
"""
import subprocess, sys
from pathlib import Path
import numpy as np
from kokoro_onnx import Kokoro
from scipy.signal import firwin2, fftconvolve, welch

OUT = Path(__file__).resolve().parent.parent / 'public/audio'
SR = 24000
LINES = {
    'next-home': 'The next station is, Liam Voo. Liam Voo station.',
    'next-social': 'The next station is, Social. Social station.',
    'next-case-studies': 'The next station is, Case Studies. Case Studies station.',
    'next-projects': 'The next station is, Projects. Projects station.',
    'next-art': 'The next station is, Art. Art station.',
    'next-contact': 'The next station is, Contact. This is the terminal station.',
    'welcome': 'Welcome to Liam Voo station.',
}
BANDS = np.array([0, 120, 250, 500, 1000, 2000, 3000, 4500, 7000, SR / 2])
MATCH = 0.55  # the real clips are muffled by the train; go part of the way so every word stays clear


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)


def tone(a):
    f, p = welch(a, SR, nperseg=1024)
    db = np.array([10 * np.log10(p[(f >= lo) & (f < hi)].mean() + 1e-12) for lo, hi in zip(BANDS[:-1], BANDS[1:])])
    return db - db.max()


real = np.mean([tone(load(OUT / f'{n}.mp3')) for n in ('stand-clear',)], axis=0)
folder = Path(sys.argv[1])
voice = Kokoro(str(folder / 'kokoro-v1.0.onnx'), str(folder / 'voices-v1.0.bin'))
announcer = voice.get_voice_style('af_kore') * 0.5 + voice.get_voice_style('af_sarah') * 0.5
rng = np.random.default_rng(7)
t = np.arange(int(SR * 0.28)) / SR
car = rng.normal(size=t.size) * np.exp(-t * 26) * (t > 0.006)
car /= np.sqrt((car ** 2).sum())

for name, text in LINES.items():
    a, _ = voice.create(text, voice=announcer, speed=0.93, lang='en-us')
    gain = np.clip((real - tone(a)) * MATCH, -12, 6)
    mid = np.concatenate([[0], (BANDS[1:-2] + BANDS[2:-1]) / 2, [SR / 2]])
    g = np.concatenate([[-30], gain[1:-1], [-30]])
    a = fftconvolve(a, firwin2(513, mid, 10 ** (g / 20), fs=SR), mode='same')
    a = np.concatenate([a, np.zeros(t.size)])
    a = a + 0.16 * fftconvolve(a, car)[:a.size]
    loud = np.abs(a) > 0.02 * np.abs(a).max()
    a *= 0.135 / np.sqrt((a[loud] ** 2).mean())
    a = np.tanh(a * 1.25) / 1.25
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-ar', '44100', '-b:a', '96k', str(OUT / f'{name}.mp3')], input=a.astype(np.float32).tobytes(), check=True)
    print(name, round(a.size / SR, 1), 's', [round(x) for x in tone(a)])
print('real', [round(x) for x in real])
