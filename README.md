# Do finala ⚽

Dnevna nogometna kviz igra na hrvatskom: 8 kategorija, 25 sekundi, jedan odgovor po kategoriji.
Što je odgovor rjeđi među igračima, to dalje stižeš od amaterske lige do Lige prvaka.

## Struktura
- `db/` – PostgreSQL shema, funkcije igre, početni podaci i test (vidi `db/README.md`)
- `prototype/` – jednostavni prototip igre u jednoj HTML datoteci (bez baze)

## Brzi početak
    cd db && docker compose up -d
    psql postgres://dokle:dokle@localhost:5432/dokle -f 004_smoke_test.sql   # očekuje "SVE OK"

Novi koraci (backend, frontend) dolaze u zasebne mape pokraj `db/`.
