#!/usr/bin/env python3
"""igraci.txt -> web/data/players.json (za sync_players)."""
import json, os, sys
here = os.path.dirname(os.path.abspath(__file__))
POS = {"Vratar", "Branič", "Vezni", "Krilo", "Napadač"}
out, seen = [], set()
for n, ln in enumerate(open(os.path.join(here, "igraci.txt"), encoding="utf8"), 1):
    ln = ln.strip()
    if not ln or ln.startswith("#"): continue
    p = [x.strip() for x in ln.split("|")]
    if len(p) != 6: sys.exit(f"red {n}: očekivano 6 polja")
    name, al, country, pos, born, clubs = p
    clubs = [c.strip() for c in clubs.split(">") if c.strip()]
    if pos not in POS: sys.exit(f"red {n}: pozicija {pos}")
    if len(clubs) < 2: sys.exit(f"red {n}: premalo klubova")
    if name.lower() in seen: sys.exit(f"red {n}: duplikat {name}")
    seen.add(name.lower())
    out.append({"name": name, "aliases": [a.strip() for a in al.split(",") if a.strip()], "country": country,
                "position": pos, "born": int(born), "clubs": clubs})
json.dump(out, open(os.path.join(here, "..", "..", "web", "data", "players.json"), "w", encoding="utf8"), ensure_ascii=False)
print(len(out), "igrača")
