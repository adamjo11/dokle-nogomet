import * as F from "country-flag-icons/react/3x2";

// Nazivi država iz baze igrača -> ISO oznaka zastave
const CODE: Record<string, keyof typeof F> = {
  "Hrvatska": "HR", "Argentina": "AR", "Portugal": "PT", "Brazil": "BR", "Francuska": "FR", "Norveška": "NO", "Poljska": "PL",
  "Švedska": "SE", "Engleska": "GB_ENG", "Obala Slonovače": "CI", "Italija": "IT", "Španjolska": "ES", "Urugvaj": "UY",
  "Wales": "GB_WLS", "Njemačka": "DE", "Belgija": "BE", "Nizozemska": "NL", "Egipat": "EG", "Senegal": "SN", "Južna Koreja": "KR",
  "Čile": "CL", "Kolumbija": "CO", "Ukrajina": "UA", "Češka": "CZ", "Irska": "IE", "Danska": "DK", "Srbija": "RS",
  "Bosna i Hercegovina": "BA", "Bugarska": "BG", "Rumunjska": "RO", "Gabon": "GA", "Liberija": "LR", "Nigerija": "NG", "Gana": "GH",
  "Alžir": "DZ", "Maroko": "MA", "SAD": "US", "Trinidad i Tobago": "TT", "Turska": "TR", "Slovenija": "SI", "Mađarska": "HU",
  "Slovačka": "SK", "Švicarska": "CH", "Škotska": "GB_SCT", "Japan": "JP", "Australija": "AU", "Kosovo": "XK", "Albanija": "AL",
  "Sjeverna Irska": "GB_NIR", "Kamerun": "CM", "Grčka": "GR", "Austrija": "AT", "Rusija": "RU", "Togo": "TG", "Ekvador": "EC", "Kanada": "CA", "Peru": "PE", "Meksiko": "MX", "Crna Gora": "ME", "Gvineja Bisau": "GW", "Gruzija": "GE", "Uzbekistan": "UZ", "Venezuela": "VE", "Gambija": "GM", "Paragvaj": "PY", "Srednjoafrička Republika": "CF", "Dominikanska Republika": "DO", "Burkina Faso": "BF", "Mali": "ML", "Armenija": "AM", "Gvineja": "GN", "Sjeverna Makedonija": "MK", "DR Kongo": "CD", "Jamajka": "JM", "Island": "IS",
};

// Zastava kao SVG (emoji zastave ne prikazuju se na Windowsima)
export function Flag({ country, className = "flag" }: { country: string; className?: string }) {
  const code = CODE[country];
  const C = code ? (F[code] as React.ComponentType<React.SVGProps<SVGSVGElement>> | undefined) : undefined;
  if (!C) return <span className={className} aria-hidden>🌍</span>;
  return <C className={className} aria-hidden role="img" />;
}
