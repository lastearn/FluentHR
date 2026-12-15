"""Generate neural voice MP3s (en-GB-SoniaNeural, same voice as employment-trainer).
Runs in GitHub Actions: pip install edge-tts && python tts.py
Collects every fixed English text the site reads aloud from index.html.
"""
import asyncio, json, os, re
import edge_tts

VOICE = "en-GB-SoniaNeural"
OUT = "audio"


def clean(t):
    t = re.sub(r"<[^>]+>", "", str(t))
    t = re.sub(r"[{}]", "", t)
    t = re.sub(r"\(.*?\)", "", t)
    t = re.sub(r"\s*/\s*", ", ", t)
    return re.sub(r"\s+", " ", t).strip()


def key(t):
    k = clean(t).lower()
    k = re.sub(r"[’']", "", k)
    k = re.sub(r"[^a-z0-9]+", "-", k).strip("-")
    return k[:80]


def texts():
    html = open("index.html", encoding="utf-8").read()
    src = json.JSONDecoder().raw_decode(html, html.index("const source=") + len("const source="))[0]
    out = []
    for w in src["words"]:
        p = w.split("|")
        out += [p[0], p[2] if len(p) > 2 else ""]
    for t in src["topics"]:
        p = t.split("|")
        out += p[1:5]
    f = src["f2"]
    out.append(clean(f[49]) + " " + ". ".join(f[51:55]))
    m = re.search(r"const model='((?:[^'\\]|\\.)*)'", html)
    if m:
        out.append(m.group(1).replace("\\'", "'"))
    seen, items = set(), []
    for t in out:
        c = clean(t)
        if not c or re.search(r"[а-яё]", c, re.I):
            continue
        k = key(c)
        if k and k not in seen:
            seen.add(k)
            items.append((k, c))
    return items


async def one(k, t, sem):
    path = os.path.join(OUT, k + ".mp3")
    if os.path.exists(path) and os.path.getsize(path) > 500:
        return
    async with sem:
        for _ in range(3):
            try:
                await edge_tts.Communicate(t, VOICE, rate="-5%").save(path)
                return
            except Exception as e:
                print("retry", k, e)
                await asyncio.sleep(2)


async def main():
    os.makedirs(OUT, exist_ok=True)
    items = texts()
    sem = asyncio.Semaphore(6)
    await asyncio.gather(*(one(k, t, sem) for k, t in items))
    done = sorted(f[:-4] for f in os.listdir(OUT) if f.endswith(".mp3") and os.path.getsize(os.path.join(OUT, f)) > 500)
    json.dump(done, open(os.path.join(OUT, "index.json"), "w"))
    print(f"OK: {len(done)} of {len(items)} audio files ready")


asyncio.run(main())
