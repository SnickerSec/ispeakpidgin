#!/usr/bin/env python3
"""Phonemes heard in each clip, and phonemes its respelling should produce.

Helper for audit-clips.js. The first line on stdin is {"classes": {name: [phonemes]}}, the sounds
that can occur here; the rest are {"file", "path", "spoken"}. Writes {"file", "heard",
"expected", "margin"} per clip. margin is how much better the audio fits what was heard than what
was expected (log probability): small means the recogniser itself was in two minds. Both sides use the espeak phoneme set: the acoustic
model was trained on espeak labels, so they compare directly. Runs locally; no audio leaves
the machine. The model reports sounds rather than words, unlike Whisper, which hears an odd
"kine" as the nearest English word and hides the mistake.
"""
import ctypes
import hashlib
import itertools
import json
import os
import re
import sys
import urllib.request

import av
import espeakng_loader
import numpy as np
import onnxruntime as ort

REPO = ("https://huggingface.co/onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX/resolve/"
        "c69750f5043e5e1f8a71ab95dd3b98338c280c92/")
FILES = {
    "model.onnx": ("onnx/model_quantized.onnx", "3d1479b5c70836645a4310902479f7f7e8bbc8c16c58745d918804f4f6f9d120"),
    "vocab.json": ("vocab.json", "d732ab2456c0c017930001dc9af0b41b3b93d25b2eb9740bf9d925508d7d87d0"),
}


def fetch_model(directory):
    os.makedirs(directory, exist_ok=True)
    for name, (remote, digest) in FILES.items():
        path = os.path.join(directory, name)
        if not os.path.exists(path):
            print(f"Downloading {name}...", file=sys.stderr)
            urllib.request.urlretrieve(REPO + remote, path + ".part")
            os.replace(path + ".part", path)
        with open(path, "rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != digest:
                raise SystemExit(f"{path} does not match its pinned checksum; delete it and retry")


def load_espeak():
    lib = ctypes.CDLL(espeakng_loader.get_library_path())
    lib.espeak_TextToPhonemes.restype = ctypes.c_char_p
    if lib.espeak_Initialize(2, 0, str(espeakng_loader.get_data_path()).encode(), 0) < 0:
        raise SystemExit("espeak-ng failed to initialise")
    if lib.espeak_SetVoiceByName(b"en-us") != 0:
        raise SystemExit("espeak-ng has no en-us voice")
    return lib


# Respelled syllables espeak misreads: "mow-kah" is "mau", not "mow the lawn", and "laow" is one
# syllable. Only within hyphens or alone, so English words containing them are left to espeak.
AU_SYLLABLE = re.compile(r"(?<![^\W_])(?:([hklmnpw]?)aow|([km])ow)(?![^\W_])", re.IGNORECASE)


def expected_phonemes(lib, text, symbols):
    out, end = [], 0
    for match in AU_SYLLABLE.finditer(text):
        out += espeak_phonemes(lib, text[end:match.start()], symbols)
        consonant = (match[1] or match[2] or "").lower()
        out += [consonant, "aʊ"] if consonant else ["aʊ"]
        end = match.end()
    return out + espeak_phonemes(lib, text[end:], symbols)


# Words sent to the voice without a respelling and shaped like Hawaiian or Japanese (huhu, kimochi).
# espeak reads them by English rules ("i mua" as "eye mew-a"), so the plain-vowel reading counts too.
OPEN_WORD = re.compile(r"(?:(?:ch|sh|ts|[bdfghjklmnprstvwyz])?[aeiou])+n?", re.IGNORECASE)
LETTERS = {"a": "ɑː", "e": "eɪ", "i": "iː", "o": "oʊ", "u": "uː", "ch": "tʃ", "sh": "ʃ", "y": "j",
           "j": "dʒ", "g": "ɡ", "r": "ɹ"}
MAX_READINGS = 16


def readings(lib, text, symbols):
    """Every acceptable phoneme sequence for the text, espeak's own first."""
    words = []
    for word in text.split():
        options = [expected_phonemes(lib, word, symbols)]
        bare = word.strip(".,!?;:\"").lower()
        if OPEN_WORD.fullmatch(bare):
            options.append([LETTERS.get(x, x) for x in re.findall(r"ch|sh|ts|[a-z]", bare)])
        words.append(options)
    whole = expected_phonemes(lib, text, symbols)
    combined = itertools.islice(itertools.product(*words), MAX_READINGS)
    return [whole] + [[p for word in combo for p in word] for combo in combined]


def espeak_phonemes(lib, text, symbols):
    pointer = ctypes.c_char_p(text.encode())
    ipa = []
    while pointer.value is not None:
        part = lib.espeak_TextToPhonemes(ctypes.byref(pointer), 1, 0x02)
        ipa.append((part or b"").decode())
    ipa = " ".join(ipa)
    out, i = [], 0
    while i < len(ipa):
        match = next((s for s in symbols if ipa.startswith(s, i)), None)
        if match:
            out.append(match)
        i += len(match) if match else 1  # stress marks and spaces are not in the vocabulary
    return out


def decode(path):
    resampler = av.AudioResampler(format="flt", layout="mono", rate=16000)
    chunks = []
    with av.open(path) as container:
        for frame in container.decode(audio=0):
            chunks += [x.to_ndarray().ravel() for x in resampler.resample(frame)]
    chunks += [x.to_ndarray().ravel() for x in resampler.resample(None)]
    audio = np.concatenate(chunks)
    return ((audio - audio.mean()) / (audio.std() + 1e-7)).astype("float32")


def ctc_logprob(logp, labels):
    """Log probability of a label sequence given (frames, labels) log probs; blank is column 0."""
    seq = [0]
    for label in labels:
        seq += [label, 0]
    seq = np.array(seq)
    skip = np.zeros(len(seq), bool)  # a blank between two different labels may be skipped
    skip[2:] = (seq[2:] != 0) & (seq[2:] != seq[:-2])
    alpha = np.full(len(seq), -np.inf)
    alpha[:2] = logp[0, seq[:2]]
    for frame in logp[1:]:
        total = np.logaddexp(alpha, np.concatenate(([-np.inf], alpha[:-1])))
        two = np.concatenate(([-np.inf, -np.inf], alpha[:-2]))[:len(seq)]
        total = np.where(skip, np.logaddexp(total, two), total)
        alpha = total + frame[seq]
    return float(np.logaddexp(alpha[-1], alpha[-2]) if len(seq) > 1 else alpha[-1])


def main():
    directory = sys.argv[1]
    fetch_model(directory)
    options = ort.SessionOptions()
    options.intra_op_num_threads = int(sys.argv[2]) if len(sys.argv) > 2 else 4
    session = ort.InferenceSession(os.path.join(directory, "model.onnx"), options,
                                   providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name
    with open(os.path.join(directory, "vocab.json"), encoding="utf-8") as f:
        vocab = {i: s for s, i in json.load(f).items()}
    special = {"<pad>", "<s>", "</s>", "<unk>", "|"}
    index = {symbol: i for i, symbol in vocab.items()}
    symbols = sorted((x for x in index if x not in special), key=len, reverse=True)
    espeak = load_espeak()

    # The model knows many languages and will report Mandarin tones or Arabic consonants on a
    # clean "pow". Keep only sounds that occur here, and let spellings of one sound (a, ɑ, ɑː) add
    # up, so three near-identical symbols do not lose to one wrong one.
    classes = json.loads(sys.stdin.readline())["classes"]
    names = list(classes)
    members = [[index[p] for p in classes[name] if p in index] for name in names]
    kept = [index["<pad>"]] + [i for group in members for i in group]
    owner = np.array([0] + [n + 1 for n, group in enumerate(members) for _ in group])
    class_id = {name: n + 1 for n, name in enumerate(names)}
    class_of = {p: name for name in names for p in classes[name]}

    # Keyed on the audio itself, so a replaced clip is heard afresh and nothing else is.
    cache = os.path.join(directory, "heard")
    os.makedirs(cache, exist_ok=True)

    def logits_for(path):
        with open(path, "rb") as f:
            saved = os.path.join(cache, hashlib.md5(f.read()).hexdigest() + ".npy")
        if not os.path.exists(saved):
            logits = session.run(None, {input_name: decode(path)[None]})[0][0]
            np.save(saved + f".{os.getpid()}.npy", logits.astype("float16"))
            os.replace(saved + f".{os.getpid()}.npy", saved)
        return np.load(saved).astype("float64")

    for line in sys.stdin:
        job = json.loads(line)
        options = readings(espeak, job["spoken"], symbols)
        result = {"file": job["file"], "expected": options[0]}
        try:
            logits = logits_for(job["path"])[:, kept]
            probs = np.exp(logits - logits.max(-1, keepdims=True))
            probs /= probs.sum(-1, keepdims=True)
            pooled = np.stack([probs[:, owner == n].sum(-1) for n in range(len(names) + 1)], -1)
            heard, previous = [], 0
            for n in pooled.argmax(-1):
                if n != previous and n:
                    heard.append(names[n - 1])
                previous = n
            result["heard"] = heard
            logp = np.log(pooled + 1e-12)
            fits = [ctc_logprob(logp, [class_id[class_of[p]] for p in option if p in class_of]) for option in options]
            best = int(np.argmax(fits))
            result["expected"] = options[best]
            result["margin"] = round(ctc_logprob(logp, [class_id[x] for x in heard]) - fits[best], 2)
        except Exception as error:  # one unreadable clip is a finding, not a reason to stop
            result["error"] = str(error)
        print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
