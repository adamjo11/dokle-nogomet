"use client";
import { useEffect, useRef, useState } from "react";
import { Flag } from "@/lib/flags";
import { useI18n } from "@/lib/i18n";

export type Item = { id: number; name: string; country: string };
const NONE: string[] = []; // stabilna zadana vrijednost (nova [] pri svakom renderu stvarala je beskonačnu petlju)

// Polje s autocompleteom igrača (pretraga ne ovisi o dijakritici). onPick dobiva odabranog igrača.
export default function PlayerPicker({ onPick, busy, label, exclude = NONE }: { onPick: (it: Item) => void; busy: boolean; label?: string; exclude?: string[] }) {
  const { t, country } = useI18n();
  const [text, setText] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [hi, setHi] = useState(0);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const term = text.trim();
    if (term.length < 2) { setItems((cur) => (cur.length ? [] : cur)); return; }
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      const r = await fetch("/api/karijera/search?q=" + encodeURIComponent(term)).then((x) => x.json()).catch(() => null);
      if (mine === seq.current && r?.items) { setItems((r.items as Item[]).filter((i) => !exclude.includes(i.name))); setHi(0); }
    }, 140);
    return () => clearTimeout(t);
  }, [text, exclude]);

  function pick(it: Item) { setText(""); setItems([]); setOpen(false); onPick(it); setTimeout(() => input.current?.focus(), 0); }
  function onKey(e: React.KeyboardEvent) {
    if (!items.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => (h + 1) % items.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => (h - 1 + items.length) % items.length); }
    else if (e.key === "Enter") { e.preventDefault(); pick(items[hi]); }
    else if (e.key === "Escape") setOpen(false);
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (items[hi]) pick(items[hi]); }}>
      <div className="ac">
        <input ref={input} value={text} autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40}
          placeholder={t("c.typeName")} aria-label={t("c.nameLabel")} role="combobox" aria-expanded={open && items.length > 0} aria-autocomplete="list"
          onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={onKey} />
        {open && items.length > 0 && (
          <div className="menu" role="listbox">
            {items.map((it, i) => (
              <button type="button" key={it.id} role="option" aria-selected={i === hi} className={i === hi ? "hi" : ""} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(it)}>
                <span>{it.name}</span><small><Flag country={it.country} />{country(it.country)}</small>
              </button>
            ))}
          </div>
        )}
      </div>
      <button disabled={busy || !items[hi]}>{busy ? t("c.checking") : (label ?? t("c.guess"))}</button>
    </form>
  );
}
