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
bys = {}
for f in sorted(glob.glob(f"db/seed/{EDITION}-*.txt")):
    cur = None
    for ln, raw in enumerate(open(f, encoding="utf-8"), 1):
        line = raw.strip()
        if not line or line.startswith("#"): continue
        if line.startswith("@@"):
            parts = [x.strip() for x in line[2:].split("|")]
            slug = re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", norm(parts[0]))).strip("-")
            cur = bys.get(slug) or {"slug": slug, "name": parts[0], "person": "person" in parts[1:], "answers": [], "seen": {}, "alias_owner": {}}
            if slug not in bys: cats.append(cur)
            elif cur["name"] == "x" and parts[0] != "x":
                cur["name"] = parts[0]; cur["person"] = cur["person"] or "person" in parts[1:]
            bys[slug] = cur; continue
        if line.startswith(">"):
            items = [x.strip() for x in line[1:].split(";") if x.strip()]
        else:
            items = None
        if line.startswith("@"):
            parts = [p.strip() for p in line[1:].split("|")]
            cur = bys.get(parts[0]) or {"slug": parts[0], "name": parts[1], "person": "person" in parts[2:], "answers": [], "seen": {}, "alias_owner": {}}
            if parts[0] not in bys: cats.append(cur)
            elif cur["name"] == "x" and parts[1] != "x":
                cur["name"] = parts[1]; cur["person"] = cur["person"] or "person" in parts[2:]
            bys[parts[0]] = cur; continue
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
TH = [(.20, 20), (.10, 40), (.05, 80), (.025, 120), (.01, 160), (.005, 200), (0, 300)]
def tier(sh):
    for t, k in TH:
        if sh >= t: return k
REF = [None, .14, .07, .035, .016, .0072, .0030]   # tipicni udio po razredu (T20 dobiva ostatak)
TOTAL = 20000
def shares(n):
    """Udjeli odgovora (od najcescega) tako da svaki bodovni razred (20..300) bude zastupljen cim je moguce.
    Za dovoljno odgovora: potencijski zakon r^-s s najmanjim s koji pokriva svih 7 razreda."""
    if n >= 8:
        s = 0.8
        while s < 6:
            w = [r ** -s for r in range(1, n + 1)]; t = sum(w)
            sh = [x / t for x in w]
            if len({tier(x) for x in sh}) == 7: return sh
            s += 0.05
    idx = [round(i * 6 / max(1, n - 1)) for i in range(n)] if n > 1 else [0]
    sh = [REF[k] if k else 0 for k in idx]
    sh[0] = 1 - sum(sh)
    return sh
cov = collections.Counter()
for c in cats:
    sh = shares(len(c["answers"]))
    for a, x in zip(c["answers"], sh): a["weight"] = max(1, round(x * TOTAL))
    cov[len({tier(x) for x in sh})] += 1
    out["categories"].append({"slug": c["slug"], "name": c["name"], "answers": c["answers"]})
    print(f"{len(c['answers']):4d}  {c['slug']}  razreda={len({tier(x) for x in sh})}")
print("pokrivenost razreda (broj razreda: kategorija):", dict(cov))
json.dump(out, open(f"web/data/{EDITION}.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print("UKUPNO", sum(len(c["answers"]) for c in cats), "odgovora u", len(cats), "kategorija")
print("\n".join(warn))
