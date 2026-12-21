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
        if line.startswith("@@"):
            parts = [x.strip() for x in line[2:].split("|")]
            slug = re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", norm(parts[0]))).strip("-")
            cur = {"slug": slug, "name": parts[0], "person": "person" in parts[1:], "answers": [], "seen": {}, "alias_owner": {}}
            cats.append(cur); continue
        if line.startswith(">"):
            items = [x.strip() for x in line[1:].split(";") if x.strip()]
        else:
            items = None
        if line.startswith("@"):
            parts = [p.strip() for p in line[1:].split("|")]
            cur = {"slug": parts[0], "name": parts[1], "person": "person" in parts[2:], "answers": [], "seen": {}, "alias_owner": {}}
            cats.append(cur); continue
        for item in (items if items is not None else [line]):
            disp, _, al = item.partition("|")
            disp = disp.strip(); al = [x.strip() for x in al.split(",") if x.strip()]
            auto = True
            if disp.endswith(" -"): disp = disp[:-2].strip(); auto = False
            al = [x[:-2].strip() if x.endswith(" -") else x for x in al]
            if "-" in al: al.remove("-"); auto = False
            n = norm(disp)
            if not n: warn.append(f"{f}:{ln} prazno"); continue
            if n in cur["seen"]: warn.append(f"duplikat u {cur['slug']}: {disp}"); continue
            names = [n] + [norm(x) for x in al]
            if cur["person"] and auto and len(disp.split()) > 1: names.append(norm(disp.split()[-1]))
            keep = []
            for x in dict.fromkeys(y for y in names if y):
                if x in cur["alias_owner"] and cur["alias_owner"][x] != n:
                    warn.append(f"alias '{x}' ({disp}) već pripada '{cur['alias_owner'][x]}' u {cur['slug']}"); continue
                cur["alias_owner"][x] = n; keep.append(x)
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
