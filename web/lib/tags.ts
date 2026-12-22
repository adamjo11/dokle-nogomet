// Katalog oznaka za bingo (vrijednosti su ključevi u players.tags; popis imena je u data/tags.json).
export type TagDef = { key: string; icon: string } & Record<"hr" | "en" | "de" | "es" | "it", string>;
export const TAGS: TagDef[] = [
  { key: "sp_pobjednik", icon: "🏆", hr: "Svjetski prvak", en: "World Cup winner", de: "Weltmeister", es: "Campeón del Mundo", it: "Campione del mondo" },
  { key: "ep_pobjednik", icon: "🏆", hr: "Europski prvak", en: "Euro winner", de: "Europameister", es: "Campeón de Europa", it: "Campione d'Europa" },
  { key: "sp_strijelac", icon: "👟", hr: "Najbolji strijelac SP-a", en: "World Cup top scorer", de: "WM-Torschützenkönig", es: "Goleador del Mundial", it: "Capocannoniere Mondiale" },
  { key: "zlatna_lopta", icon: "🥇", hr: "Zlatna lopta", en: "Ballon d'Or winner", de: "Ballon-d'Or-Sieger", es: "Balón de Oro", it: "Pallone d'Oro" },
  { key: "pl_strijelac", icon: "⚽", hr: "Najbolji strijelac Premier lige", en: "Premier League top scorer", de: "Torschützenkönig Premier League", es: "Máximo goleador de la Premier", it: "Capocannoniere Premier League" },
  { key: "la_strijelac", icon: "⚽", hr: "Najbolji strijelac La Lige", en: "La Liga top scorer", de: "Torschützenkönig La Liga", es: "Pichichi de La Liga", it: "Capocannoniere Liga" },
  { key: "sa_strijelac", icon: "⚽", hr: "Najbolji strijelac Serie A", en: "Serie A top scorer", de: "Torschützenkönig Serie A", es: "Máximo goleador de la Serie A", it: "Capocannoniere Serie A" },
  { key: "bl_strijelac", icon: "⚽", hr: "Najbolji strijelac Bundeslige", en: "Bundesliga top scorer", de: "Bundesliga-Torschützenkönig", es: "Máximo goleador de la Bundesliga", it: "Capocannoniere Bundesliga" },
  { key: "lp_strijelac", icon: "⭐", hr: "Najbolji strijelac Lige prvaka", en: "Champions League top scorer", de: "Champions-League-Torschützenkönig", es: "Máximo goleador de la Champions", it: "Capocannoniere Champions League" },
];
export const tagDef = (key: string) => TAGS.find((t) => t.key === key);
export const tagLabel = (key: string, lang: string) => { const d = tagDef(key); return d ? (d as unknown as Record<string, string>)[lang] ?? d.hr : key; };
