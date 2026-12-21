# Do finala ⚽

Dnevna nogometna kviz igra na hrvatskom: 8 kategorija, 25 sekundi, jedan odgovor po kategoriji.
Što je odgovor rjeđi među igračima, to dalje stižeš od amaterske lige do Lige prvaka.

## Struktura
- `db/` – PostgreSQL shema, funkcije igre, početni podaci i test (vidi `db/README.md`)
- `web/` – Next.js aplikacija (API + sučelje), vidi `web/README.md`
- `DEPLOY.md` – postavljanje na Neon + Vercel
- `prototype/` – jednostavni prototip igre u jednoj HTML datoteci (bez baze)

## Brzi početak
    cd db && docker compose up -d
    cd ../web && npm install && cp .env.example .env.local && npm run dev   # http://localhost:3000

Test baze: `psql postgres://dokle:dokle@localhost:5432/dokle -f db/004_smoke_test.sql` (očekuje "SVE OK").
