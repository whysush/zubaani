"""Speaks every case with an Indian AI voice (Piper), then records it the way a shop sounds.
   python speak.py cases.jsonl ttsdir wavdir [workers]"""
import gc, json, os, sys, wave, zlib
from multiprocessing import Pool
import numpy as np
os.environ.setdefault('OMP_NUM_THREADS', '1')
CASES, TTS, OUT = sys.argv[1:4]
WORKERS = int(sys.argv[4]) if len(sys.argv) > 4 else 11
V = {}
def voice(name):
    import onnxruntime as ort
    from piper import PiperVoice
    if name not in V:
        V.clear(); gc.collect()  # one voice at a time: every worker holding all of them once ran the laptop out of memory
        v = PiperVoice.load(f'{TTS}/{name}.onnx'); v.session = None
        o = ort.SessionOptions(); o.enable_cpu_mem_arena = False; o.intra_op_num_threads = 1; o.inter_op_num_threads = 1
        v.session = ort.InferenceSession(f'{TTS}/{name}.onnx', o, providers=['CPUExecutionProvider'])
        V[name] = v
    return V[name]
def synth(name, text, spk, rate):
    from piper import SynthesisConfig
    v = voice(name)
    cfg = SynthesisConfig(speaker_id=spk if v.config.num_speakers > 1 else None, length_scale=1 / rate * (v.config.length_scale or 1))
    x = np.concatenate([c.audio_float_array for c in v.synthesize(text, cfg)] or [np.zeros(1600, np.float32)])
    from scipy.signal import resample_poly
    sr = v.config.sample_rate
    g = np.gcd(sr, 16000)
    return resample_poly(x, 16000 // g, sr // g).astype(np.float32)
BABBLE = None
def noise(kind, n, r):
    """Background of unit loudness."""
    global BABBLE
    if kind == 'fan':
        f = np.fft.rfftfreq(n, 1 / 16000); s = np.fft.rfft(r.standard_normal(n)) / np.maximum(f, 40) ** 0.9
        x = np.fft.irfft(s, n) + 0.002 * np.sin(2 * np.pi * 100 * np.arange(n) / 16000)
    else:
        if BABBLE is None: BABBLE = np.load(f'{OUT}/babble.npy')
        at = r.integers(0, len(BABBLE) - n); x = BABBLE[at:at + n]
        f = np.fft.rfftfreq(n, 1 / 16000); s = np.fft.rfft(r.standard_normal(n)) / np.maximum(f, 60) ** 0.5
        street = np.fft.irfft(s, n); x = x / (x.std() + 1e-9) + 0.5 * street / (street.std() + 1e-9)
    return x / (x.std() + 1e-9)
def record(x, kind, r):
    """What the microphone gets: room, background, distance, a cheap phone."""
    from scipy.signal import butter, sosfilt, fftconvolve
    lead, tail = int(16000 * r.uniform(0.15, 0.5)), int(16000 * r.uniform(0.3, 0.6))
    x = x / (np.abs(x).max() + 1e-9) * 0.5
    x = np.concatenate([np.zeros(lead), x, np.zeros(tail)])
    level = float(np.sqrt(np.mean(x[np.abs(x) > 0.02] ** 2))) if (np.abs(x) > 0.02).any() else 0.1
    if kind == 'room' or kind.startswith('shop'):
        t60 = r.uniform(0.15, 0.4); n = int(16000 * t60); ir = r.standard_normal(n) * 10 ** (-3 * np.arange(n) / n) * 0.06; ir[0] = 1
        x = fftconvolve(x, ir)[:len(x)]
    if kind.startswith('shop'): x = x + noise('shop', len(x), r) * level * 10 ** (-int(kind[4:]) / 20)
    if kind == 'fan': x = x + noise('fan', len(x), r) * level * 10 ** (-15 / 20)
    if kind == 'room': x = x + r.standard_normal(len(x)) * level * 10 ** (-32 / 20)
    if kind == 'quiet': x = x * 0.06 + r.standard_normal(len(x)) * 0.0006
    if kind == 'phone':
        x = sosfilt(butter(4, [250, 3600], 'bandpass', fs=16000, output='sos'), x); x = np.tanh(x * 3) / 3 + r.standard_normal(len(x)) * level * 0.015
    return np.clip(x, -1, 1)
def save(path, x):
    with wave.open(path + '.tmp', 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes((x * 32767).astype('<i2').tobytes())
    os.replace(path + '.tmp', path)
def work(c):
    secs = 0
    for k, text in enumerate(c['speak']):
        p = f"{OUT}/{c['id']}_{k}.wav"
        if os.path.exists(p): continue
        r = np.random.default_rng(zlib.crc32(f"{c['id']}_{k}".encode()))
        try:
            x = record(synth(c['voice'], text, c['spk'], c['rate']), c['noise'], r)
        except Exception as e: print('FAILED', c['id'], text, repr(e)[:200], flush=True); continue
        save(p, x); secs += len(x) / 16000
    return secs
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    cases = [json.loads(l) for l in open(CASES)]
    if not os.path.exists(f'{OUT}/babble.npy'):  # people talking in the background: many voices at once
        r = np.random.default_rng(1); n = 16000 * 90; mix = np.zeros(n)
        for c in r.choice(np.array([c for c in cases if c['lang'] in ('hi', 'gu', 'ta', 'mr')], dtype=object), 420, replace=False):
            x = synth(c['voice'], c['speak'][0], c['spk'], c['rate']); at = r.integers(0, n - len(x)); mix[at:at + len(x)] += x / (x.std() + 1e-9) * r.uniform(0.4, 1)
        np.save(f'{OUT}/babble.npy', mix)
    cases.sort(key=lambda c: c['voice'])
    done = secs = 0
    with Pool(WORKERS, maxtasksperchild=None) as pool:
        for s in pool.imap_unordered(work, cases, chunksize=40):
            done += 1; secs += s
            if done % 2000 == 0: print(f'{done}/{len(cases)} {secs / 3600:.1f} h of speech', flush=True)
    print(f'DONE {done} cases, {secs / 3600:.1f} h of speech')
