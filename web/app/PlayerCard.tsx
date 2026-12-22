"use client";
import { Flag } from "@/lib/flags";
import { useI18n } from "@/lib/i18n";

const POS: Record<string, string> = { Vratar: "42", Branič: "205", Vezni: "150", Krilo: "280", Napadač: "8" };
const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase()).slice(0, 2).join("");

// Kartica igrača bez fotografije: inicijali na boji pozicije, zastava države, podaci.
export default function PlayerCard({ name, country, position, born, clubs }: { name: string; country: string; position: string; born: number; clubs?: string[] }) {
  const { country: cn, pos } = useI18n();
  return (
    <div className="pcard" style={{ ["--ph" as string]: POS[position] ?? "150" }}>
      <div className="pface" aria-hidden>
        <span>{initials(name)}</span>
        <Flag country={country} className="flag pbadge" />
      </div>
      <div className="pinfo">
        <div className="pname">{name}</div>
        <div className="pmeta"><Flag country={country} /> {cn(country)}</div>
        <div className="pmeta"><b className="ppos">{pos(position)}</b> · {born}.</div>
        {clubs && <div className="pclubs">{clubs.join(" → ")}</div>}
      </div>
    </div>
  );
}
