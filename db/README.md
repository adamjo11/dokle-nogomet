# Baza za dnevnu kviz igru (PostgreSQL 14+)

## Pokretanje
    docker compose up -d                       # kreira bazu i učita 001–003
    psql postgres://dokle:dokle@localhost:5432/dokle -f 004_smoke_test.sql   # provjera (piše "SVE OK")

Radi i na Supabaseu/Neonu: u SQL editoru izvrši 001, 002 i 003 redom.

## Datoteke
- `001_schema.sql` – tablice (edicije, kategorije, odgovori, aliasi, korisnici, partije, lige)
- `002_functions.sql` – igra: `start_play`, `current_question`, `submit_answer`, moderacija, ljestvice, streak
- `003_seed.sql` – edicije `nogomet` i `geometrija` s početnim odgovorima
- `005_submit_guard.sql`, `006_pending_km.sql` – zaštita od dvostrukog slanja i bodovi za nepoznate odgovore
- `007_sessions.sql` – sesije (prijava, odjava)
- `008`–`034` – sinkronizacija popisa, karijere, tragovi, bingo/Box2Box (`011`, `016`, `029` oznake, `030` Box2Box), ljestvice, runde, piramida, kvizovi (`025`), prijave odgovora (`027`), bodovi za priznate prijave (`033`, bodovi u obavijesti `034`) i ostalo
- `setup.sql` – sve migracije u jednoj datoteci za Neon SQL Editor (novu bazu); postojeću bazu ažuriraj samo novim migracijama
- `004_smoke_test.sql` – automatski test cijelog toka igre (pokreni nakon 001–006)

## Kako backend koristi bazu
    select * from start_play('<user_uuid>', 'nogomet');   -- počni/nastavi današnju partiju
    select * from current_question('<play_id>');           -- pozicija, kategorija, preostale sekunde
    select * from submit_answer('<play_id>', 'modric');    -- status, km, ukupno, je li gotovo
    select * from daily_leaderboard where edition='nogomet' and game_date=today_hr() order by place;
    select user_streak('<user_uuid>', 'nogomet');

Klijent nikad ne dobiva popis odgovora ni bodove unaprijed: sve računa `submit_answer`.

## Kako radi rijetkost
Težina odgovora = `prior_weight` (početna procjena) + `hits` (stvarni igrači). Udio u težini kategorije
određuje korake (`km_for_share`): ≥20 % → 25, ≥10 % → 45, ≥5 % → 70, ≥2,5 % → 100, ≥1 % → 140, rjeđe → 180.
Što više igrača igra, to su podaci točniji, a početni prior sve manje znači.

## Nepoznati odgovori (SQL; za svakodnevni rad koristi /admin u web aplikaciji)
Odgovor koji nije na popisu dobiva status `pending` i privremenih 25 koraka (da se ne isplati upisivati nasumično). Odobravanjem se retroaktivno preračuna prava rijetkost. Pregled:
    select a.id, a.display, c.name, a.hits from answers a join categories c on c.id=a.category_id
     where a.status='pending' order by a.hits desc;
    select approve_answer(ID);                -- odobri kao novi odgovor
    select approve_answer(ID, POSTOJECI_ID);  -- spoji kao varijantu pisanja postojećeg
    select reject_answer(ID);                 -- odbij (bodovi tog odgovora padaju na 0)

## Što još treba prije lansiranja
- Backend (npr. Next.js API rute) koji poziva ove funkcije; prijava Googlom puni tablicu `users`.
- Ograničenje broja zahtjeva i spojni korisnik baze samo s pravom izvršavanja ovih funkcija.
- Pregled dijakritika u `003_seed.sql` i proširenje popisa odgovora (cilj 50+ po kategoriji).
- Cron koji svaki dan unaprijed poziva `generate_daily_game('nogomet', current_date + 1)`.


## Popisi odgovora (izvor istine)

Odgovori se ne pišu ručno u bazu. Urede se datoteke `db/seed/nogomet-*.txt` (redoslijed = popularnost, 1. je najčešći odgovor), pa:

```
python3 db/seed/build.py nogomet     # piše web/data/nogomet.json
```

Zatim se u adminu klikne "Učitaj popis u bazu" (poziva `sync_edition`, migracija `008_sync.sql`). Sinkronizacija je idempotentna, ništa ne briše, a pogoci igrača (`hits`) ostaju.
