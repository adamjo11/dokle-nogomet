"use client";
import { useEffect, useState } from "react";

// Arhivski način: stranica igre otvorena s ?datum=YYYY-MM-DD (samo prošli dani, bez bodovanja).
export function readArchive(): string | null {
  if (typeof window === "undefined") return null;
  const d = new URLSearchParams(window.location.search).get("datum");
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}
export function useArchive(): string | null {
  const [d, setD] = useState<string | null>(null);
  useEffect(() => setD(readArchive()), []);
  return d;
}
// Dodaje datum u tijelo zahtjeva kad je arhivski način aktivan.
export function withDate<B>(body: B): B {
  const d = readArchive();
  return d && body && typeof body === "object" ? ({ ...body, date: d } as B) : body;
}
