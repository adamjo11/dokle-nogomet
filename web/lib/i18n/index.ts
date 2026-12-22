import { hr, type Dict } from "./hr";
import { en } from "./en";
import { de } from "./de";
import { es } from "./es";
import { it } from "./it";

export const LANGS = ["hr", "en", "de", "es", "it"] as const;
export type Lang = (typeof LANGS)[number];
export const DICTS: Record<Lang, Dict> = { hr, en, de, es, it };
export const FLAG_OF: Record<Lang, string> = { hr: "HR", en: "GB", de: "DE", es: "ES", it: "IT" };
export const LOCALE: Record<Lang, string> = { hr: "hr-HR", en: "en-GB", de: "de-DE", es: "es-ES", it: "it-IT" };
