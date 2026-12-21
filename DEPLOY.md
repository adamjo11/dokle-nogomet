# Postavljanje na internet (Neon + Vercel)

## 1. Baza (Neon) – napravljeno
Projekt `dokle` (Frankfurt, AWS eu-central-1). Shema, funkcije i početni odgovori učitani su iz `db/setup.sql`.
Za novu bazu: zalijepi `db/setup.sql` u Neonov SQL Editor i pokreni.

## 2. Aplikacija (Vercel)
1. vercel.com → **Add New… → Project** → odaberi repozitorij `dokle-nogomet`
   (kad Vercel pita za pristup GitHubu, dopusti taj repozitorij).
2. **Root Directory:** `web`  (Framework: Next.js se prepozna sam).
3. **Environment Variables:** `DATABASE_URL` = Neonov connection string.
   - Neon Console → projekt `dokle` → **Connect** → uključi **Connection pooling** → kopiraj.
   - String možeš zalijepiti onakav kakav jest (`&channel_binding=require` aplikacija sama ignorira).
4. Dodaj i **`ADMIN_TOKEN`**: dugačka nasumična lozinka (najmanje 12 znakova) za stranicu `/admin`. Bez nje je admin isključen.
5. **Deploy**.

`web/vercel.json` postavlja funkcije u Frankfurt (`fra1`), blizu baze.

## 3. Nakon prvog deploya
- Otvori URL, odigraj partiju. Provjera u Neonu: `select count(*) from plays;` mora biti veći od 0.
- Nepoznati odgovori: otvori `/admin`, prijavi se lozinkom `ADMIN_TOKEN` i odobri, spoji ili odbij.
- Nove SQL promjene piši kao nove datoteke (`007_...sql`) i pokreni ih u Neon SQL Editoru.

## Sigurnost
- `DATABASE_URL` nikad ne ide u repozitorij ni u chat; samo u Vercel Environment Variables.
- Ako je string igdje procurio: Neon Console → Roles → **Reset password**, pa ažuriraj varijablu u Vercelu i redeploy.
