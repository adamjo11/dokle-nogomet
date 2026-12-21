# Web aplikacija (Next.js)

Next.js 16 (App Router) + TypeScript + `pg`. Sva logika igre (bodovanje, provjera odgovora, vrijeme) živi u bazi (`../db`); API rute samo pozivaju te funkcije.

## Pokretanje lokalno
    cd ../db && docker compose up -d      # baza (shema, funkcije, seed)
    cd ../web && npm install
    cp .env.example .env.local            # DATABASE_URL
    npm run dev                           # http://localhost:3000

Provjera: `npm run typecheck` i `npm run build`.

## API
| Ruta | Što radi |
|---|---|
| `POST /api/play/start` | započne ili nastavi današnju partiju, vraća stanje |
| `POST /api/play/answer` | `{pos, answer}` – odgovor na trenutno pitanje; `pos` sprječava dvostruko slanje |
| `GET /api/leaderboard` | današnja ljestvica |
| `GET/POST /api/leagues`, `POST /api/leagues/join` | lige s prijateljima (kod od 6 znakova) |
| `POST /api/me` | promjena prikazanog imena |
| `/admin` (+ `/api/admin/*`) | moderacija nepoznatih odgovora; zaštićeno varijablom `ADMIN_TOKEN` |

Klijent nikad ne dobiva popis odgovora ni bodove unaprijed. Vrijeme za pitanje mjeri baza (`question_started_at`), a klijentov tajmer služi samo za prikaz.

## Korisnici
Za sada su gosti: nasumični UUID u `httpOnly` cookieju, red u tablici `users`. Brisanje cookieja = novi gost.
Prijava Googlom (Auth.js) zamjenjuje `lib/session.ts` i puni `users.google_sub`/`email`; ostatak ostaje isti.

## Ograničenja i poznate stvari
- Ograničenje broja zahtjeva je u memoriji (`lib/ratelimit.ts`); za više instanci zamijeniti Redisom.
- Nepoznati odgovori čekaju moderaciju na `/admin` (odobri / spoji kao varijantu / odbij). Za prijavu postavi `ADMIN_TOKEN` (najmanje 12 znakova); bez njega je admin isključen.
- Za produkcijsku bazu koja traži SSL postavi `DATABASE_SSL=1`.
