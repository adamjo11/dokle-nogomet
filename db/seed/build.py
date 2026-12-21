#!/usr/bin/env python3
"""Čita db/seed/<edicija>-*.txt i piše web/data/<edicija>.json (izvor istine za popise odgovora).
Težina odgovora = round(1000 / rang): što je odgovor ranije na popisu, to je češći (manje koraka)."""
import json, re, sys, unicodedata, glob, collections

EDITION = sys.argv[1] if len(sys.argv) > 1 else "nogomet"
EXTRA = str.maketrans({"đ": "d", "Đ": "d", "ł": "l", "Ł": "l", "ø": "o", "Ø": "o", "ß": "ss", "æ": "ae"})

def norm(t):
    t = unicodedata.normalize("NFKD", t.translate(EXTRA))
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", t)).strip()

cats, warn = [], []
for f in sorted(glob.glob(f"db/seed/{EDITION}-*.txt")):
    cur = None
    for ln, raw in enumerate(open(f, encoding="utf-8"), 1):
        line = raw.strip()
        if not line or line.startswith("#"): continue
        if line.startswith("@"):
            parts = [p.strip() for p in line[1:].split("|")]
            cur = {"slug": parts[0], "name": parts[1], "person": "person" in parts[2:], "answers": [], "seen": {}, "alias_owner": {}}
            cats.append(cur); continue
        disp, _, al = line.partition("|")
        disp = disp.strip(); al = [a.strip() for a in al.split(",") if a.strip()]
        auto = True
        if "-" in al: al.remove("-"); auto = False
        n = norm(disp)
        if not n: warn.append(f"{f}:{ln} prazno"); continue
        if n in cur["seen"]: warn.append(f"duplikat u {cur['slug']}: {disp}"); continue
        names = [n] + [norm(a) for a in al]
        if cur["person"] and auto and len(disp.split()) > 1: names.append(norm(disp.split()[-1]))
        keep = []
        for a in dict.fromkeys(x for x in names if x):
            if a in cur["alias_owner"] and cur["alias_owner"][a] != n:
                warn.append(f"alias '{a}' ({disp}) već pripada '{cur['alias_owner'][a]}' u {cur['slug']}"); continue
            cur["alias_owner"][a] = n; keep.append(a)
        cur["seen"][n] = 1
        cur["answers"].append({"display": disp, "aliases": keep})

out = {"edition": EDITION, "categories": []}
for c in cats:
    for i, a in enumerate(c["answers"], 1): a["weight"] = max(1, round(1000 / i))
    out["categories"].append({"slug": c["slug"], "name": c["name"], "answers": c["answers"]})
    print(f"{len(c['answers']):4d}  {c['slug']}")
json.dump(out, open(f"web/data/{EDITION}.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print("UKUPNO", sum(len(c["answers"]) for c in cats), "odgovora u", len(cats), "kategorija")
print("\n".join(warn))
