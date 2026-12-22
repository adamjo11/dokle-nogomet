# Do finala ⚽

Dnevna nogometna igraonica na hrvatskom (uz engleski, njemački, španjolski i talijanski). Uživo: https://dokle-nogomet.vercel.app/

Svaka igra se igra jednom dnevno, ima vlastitu ljestvicu, a bodovi i profil vežu se uz Google račun (ili gosta).

## Igre
| Igra | Ruta | Opis |
|---|---|---|
| Do finala | `/finale` | 8 kategorija, 25 s, jedan odgovor po kategoriji; što je odgovor rjeđi, to dalje stižeš od amaterske lige do Lige prvaka. Bodovi po razinama + množitelj brzine |
| Pogodi karijeru | `/karijera` | pogodi igrača iz njegovih klubova |
| Pogodi igrača | `/igrac` | pogodi igrača iz tragova |
| Box2Box | `/bingo` | mreža 3×3 (klub / država / oznaka poput "pobjednik SP-a" ili "najbolji strijelac lige"), 3 minute, bod za svakog igrača upisanog u polje |
| Nogometni kviz | `/kviz` | dnevni kviz po ligama (Premier liga, HNL, Bundesliga, La Liga, Serie A, Liga prvaka): 6 pitanja, 30 s po pitanju, zasebna ljestvica po ligi |

Uz to: ljestvice po igri, profil, lige s prijateljima, prijava prijavljenih odgovora s obavijestima igraču, brisanje računa, pravila privatnosti (`/privatnost`).

## Admin (`/admin`)
Zaštićen varijablom `ADMIN_TOKEN`. Kartice: Kategorije (dodavanje i raspored kategorija), Odgovori (moderacija nepoznatih i prijavljenih), Kvizovi (pitanja i raspored), Igrači dana, Bingo/Box2Box (mreže po datumu, uključujući oznake).

## Struktura
- `db/` – PostgreSQL: shema, funkcije igara, migracije `001`–`030`, `setup.sql` (sve u jednom) i testovi (vidi `db/README.md`)
- `web/` – Next.js 16 aplikacija (API + sučelje + i18n), vidi `web/README.md`
- `DEPLOY.md` – postavljanje na Neon + Vercel
- `prototype/` – prvi prototip u jednoj HTML datoteci (bez baze)

## Brzi početak
    cd db && docker compose up -d
    cd ../web && npm install && cp .env.example .env.local && npm run dev   # http://localhost:3000

Test baze: `psql postgres://dokle:dokle@localhost:5432/dokle -f db/004_smoke_test.sql` (očekuje "SVE OK").

Produkcija: svaki push na `main` automatski se deploya na Vercel; nove SQL migracije pokreću se ručno na Neonu.
