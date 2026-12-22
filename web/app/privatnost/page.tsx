import type { Metadata } from "next";

export const metadata: Metadata = { title: "Pravila privatnosti – Do finala" };
export const dynamic = "force-dynamic"; // CONTACT_EMAIL se čita pri svakom zahtjevu

export default function Privatnost() {
  const contact = (process.env.CONTACT_EMAIL ?? "nogometdokle@gmail.com").trim();
  return (
    <main>
      <h1>Pravila <span>privatnosti</span></h1>
      <p className="sub">Zadnja izmjena: 21. 12. 2026.</p>

      <div className="card">
        <h2>Što spremamo</h2>
        <ul className="list" style={{ display: "block" }}>
          <li style={{ display: "block" }}><b>Igra kao gost:</b> nasumično ime ("Gost 1234"), tvoje odgovore i rezultate te cookie <code>sid</code> koji te prepoznaje na tom uređaju (do 30 dana).</li>
          <li style={{ display: "block" }}><b>Prijava Googlom:</b> tvoje ime (javno prikazujemo samo prvo ime, a možeš ga promijeniti), e-adresu (nikad se ne prikazuje drugim igračima) i Googleov identifikator računa. Lozinku nikad ne vidimo.</li>
          <li style={{ display: "block" }}><b>Igra:</b> odgovore koje upisuješ, bodove, dnevne partije, niz uzastopnih dana i članstvo u ligama.</li>
        </ul>
        <p className="mut">Ne koristimo oglase, analitiku ni tragače trećih strana. Jedini kolačići (cookieji) su tehnički: <code>sid</code> (sesija) i kratkotrajni <code>oauth</code> (samo tijekom prijave Googlom).</p>
      </div>

      <div className="card">
        <h2>Zašto</h2>
        <p>Da bi igra radila: bodovanje prema rijetkosti odgovora, ljestvice, lige s prijateljima i čuvanje niza. Podatke ne prodajemo i ne koristimo za oglašavanje.</p>
        <p className="mut">Odgovori koje igrači upisuju koriste se za izračun rijetkosti i za poboljšanje popisa odgovora, i to bez povezivanja s tvojim imenom u javnosti.</p>
      </div>

      <div className="card">
        <h2>Tko još obrađuje podatke</h2>
        <ul className="list" style={{ display: "block" }}>
          <li style={{ display: "block" }}><b>Vercel</b>: poslužuje aplikaciju (zapisnici poslužitelja mogu sadržavati IP adresu).</li>
          <li style={{ display: "block" }}><b>Neon</b>: baza podataka (poslužitelj u Frankfurtu, EU).</li>
          <li style={{ display: "block" }}><b>Google</b>: prijava.</li>
        </ul>
      </div>

      <div className="card">
        <h2>Tvoja prava</h2>
        <p>Možeš zatražiti uvid u svoje podatke i njihov ispravak. Račun i sve povezane podatke možeš sam trajno obrisati gumbom <b>Obriši moj račun</b> na početnoj stranici (to briše profil, sesije, partije, odgovore i članstva u ligama). Ligu koju si osnovao/la zadržavamo ako u njoj ima drugih članova (vlasništvo preuzima najstariji član), inače se briše.</p>
        <p>Podatke čuvamo dok imaš račun. Gostujući računi bez aktivnosti mogu se povremeno brisati.</p>
        {contact ? (
          <p>Pitanja i zahtjevi: <a href={`mailto:${contact}`}>{contact}</a></p>
        ) : null}
        <p className="mut">Ako smatraš da su ti prava povrijeđena, možeš se obratiti nadzornom tijelu (u Hrvatskoj: AZOP, azop.hr).</p>
      </div>

      <p className="mut"><a href="/">← Natrag na igre</a></p>
    </main>
  );
}
