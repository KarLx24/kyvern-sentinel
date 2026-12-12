"""Turn the raw ElevenLabs sound effects into the small web files in sounds/.

    python3 tools/build_sounds.py <folder of raw mp3s> sounds

One-shots: silence trimmed off both ends (so each one starts the instant it is triggered),
short fades, peak levelled. Loops: the ends are cross-faded into each other and a little of
the start is repeated after the end, so the page can loop a stretch inside the file and no
codec padding can ever put a click in the seam. Needs ffmpeg and numpy.
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np

SR = 44100
LOOPS = {'jet_loop', 'afterburner_loop', 'reactor_loop', 'wind_loop', 'transform_bed'}
HARD = {'lock', 'transform_end', 'footstep', 'ui_click'}  # impacts: start right on the hit, not on the quiet lead-in
MONO = {'ui_click', 'ui_open', 'lock', 'servo', 'footstep', 'state_guard', 'panel_open'}


def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def encode(x, path, mono):
    args = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-map_metadata', '-1', '-id3v2_version', '0']
    args += ['-ac', '1', '-b:a', '64k'] if mono else ['-b:a', '112k']
    subprocess.run(args + [str(path)], input=x.astype(np.float32).tobytes(), check=True)


def one_shot(x, hard):
    env = np.abs(x).max(axis=1)
    a = max(0, np.nonzero(env > env.max() * (0.1 if hard else 0.012))[0][0] - int(0.004 * SR))
    b = min(len(x), np.nonzero(env > env.max() * 0.003)[0][-1] + int(0.05 * SR))
    x = x[a:b].copy()
    fi, fo = int(0.003 * SR), min(int(0.06 * SR), len(x) // 4)
    x[:fi] *= np.linspace(0, 1, fi)[:, None]
    x[-fo:] *= np.linspace(1, 0, fo)[:, None]
    return x * (0.89 / np.abs(x).max())


def loop(x, fade=0.6, lead=0.1, tail=0.3):
    cut = int(0.15 * SR)
    x = x[cut:-cut]
    n = int(fade * SR)
    period = len(x) - n
    t = np.linspace(0, np.pi / 2, n)[:, None]
    body = x[:period].copy()
    body[:n] = x[:n] * np.sin(t) + x[period:] * np.cos(t)  # the tail fades out under the head
    body *= 0.7 / np.abs(body).max()
    reps = np.concatenate([body[-int(lead * SR):], body, body[: int(tail * SR)]])
    return reps, [lead, lead + period / SR]


def main(src, out):
    src, out = Path(src), Path(out)
    out.mkdir(exist_ok=True)
    manifest = {}
    for f in sorted(src.glob('*.mp3')):
        x = decode(f)
        entry = {}
        if f.stem in LOOPS:
            x, entry['loop'] = loop(x)
            entry['loop'] = [round(v, 4) for v in entry['loop']]
        else:
            x = one_shot(x, f.stem in HARD)
        encode(x, out / f.name, f.stem in MONO)
        entry['seconds'] = round(len(x) / SR, 2)
        manifest[f.stem] = entry
    (out / 'manifest.json').write_text(json.dumps(manifest, indent=1) + '\n')
    print(json.dumps(manifest))


main(*sys.argv[1:3])
