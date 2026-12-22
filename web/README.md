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
| `GET /api/leaderboard`, `GET /api/board` | ljestvice (Do finala / po igri) |
| `/api/karijera/*`, `/api/igrac/*` | igre Pogodi karijeru i Pogodi igrača |
| `POST /api/bingo/start`, `GET/POST /api/bingo/*` | Box2Box: start (180 s mjeri server), stanje, unos igrača, završetak |
| `/api/kviz/*` | dnevni kvizovi po ligama (30 s po pitanju) |
| `POST /api/reports` | prijava pogrešnog odgovora |
| `POST /api/admin/tags` | primjena oznaka igrača (pobjednici SP/EP, strijelci, Zlatna lopta) iz `data/tags.json` |
| `GET/POST /api/leagues`, `POST /api/leagues/join` | lige s prijateljima (kod od 6 znakova) |
| `POST /api/me/delete` | trajno brisanje vlastitog računa (`{"confirm":true}`) |
| `/privatnost` | pravila privatnosti (kontakt iz `CONTACT_EMAIL`) |
| `GET/POST /api/me` | podaci o korisniku / promjena prikazanog imena |
| `GET /api/auth/google`, `/callback`, `POST /api/auth/logout` | prijava i odjava |
| `/admin` (+ `/api/admin/*`) | moderacija nepoznatih odgovora; zaštićeno varijablom `ADMIN_TOKEN` |

Klijent nikad ne dobiva popis odgovora ni bodove unaprijed. Vrijeme za pitanje mjeri baza (`question_started_at`), a klijentov tajmer služi samo za prikaz.

## Jezici
Prijevodi su u `lib/i18n/{hr,en,de,es,it}.ts`; svi moraju imati iste ključeve (hr je zadani).

## Korisnici i prijava
- Svatko počinje kao gost ("Gost 1234"): red u `users` i sesija u `sessions`; cookie `sid` nosi nasumični ID sesije (30 dana).
- Prijava Googlom (`/api/auth/google`, OAuth 2.0 kod-tok s PKCE-om i `state` provjerom; bez dodatnih biblioteka) povezuje gosta s Google računom.
  Treba `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` i `APP_URL` (vidi `../DEPLOY.md`); bez njih se gumb ne prikazuje.
- Pri prijavi i odjavi sesija se rotira/briše; potrošeni `oauth` cookie vrijedi jednokratno.

## Ograničenja i poznate stvari
- Ograničenje broja zahtjeva je u memoriji (`lib/ratelimit.ts`); za više instanci zamijeniti Redisom.
- Nepoznati odgovori čekaju moderaciju na `/admin` (odobri / spoji kao varijantu / odbij). Za prijavu postavi `ADMIN_TOKEN` (najmanje 12 znakova); bez njega je admin isključen.
- Za produkcijsku bazu koja traži SSL postavi `DATABASE_SSL=1`.
