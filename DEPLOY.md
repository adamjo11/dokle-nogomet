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

## 4. Prijava Googlom
Bez ključeva igra radi s gostima, a gumb "Prijavi se Googlom" se ne prikazuje.

**Google Cloud Console (console.cloud.google.com):**
1. Napravi projekt (npr. `do-finala`).
2. **APIs & Services → OAuth consent screen** (u novijem sučelju: **Google Auth Platform → Branding/Audience**):
   naziv aplikacije `Do finala`, e-adresa za podršku, **User type: External**. Opsezi: samo zadani (`openid`, `email`, `profile`).
   Kad je sve spremno, **Publish app** (stanje "In production"). Za ove opsege nije potrebna Googleova provjera aplikacije;
   dok je u "Testing", prijaviti se mogu samo ručno dodani testni korisnici.
3. **Credentials → Create credentials → OAuth client ID → Web application**.
   **Authorized redirect URIs:** `https://dokle-nogomet.vercel.app/api/auth/google/callback`
   (za lokalni razvoj dodaj i `http://localhost:3000/api/auth/google/callback`).
4. Kopiraj **Client ID** i **Client secret**.

**Vercel → Settings → Environment Variables:**
| Ključ | Vrijednost |
|---|---|
| `GOOGLE_CLIENT_ID` | Client ID |
| `GOOGLE_CLIENT_SECRET` | Client secret |
| `APP_URL` | `https://dokle-nogomet.vercel.app` (bez kose crte na kraju; kasnije tvoja domena) |

Zatim **Redeploy**. Redirect URI u Googleu mora biti **točno** `APP_URL` + `/api/auth/google/callback`.

Kako radi: gost koji se prijavi zadržava današnju partiju i lige (račun se poveže s Googleom). Ako se prijaviš Googleom koji već ima račun
(npr. na drugom uređaju), dobivaš taj račun, a partija koju si igrao kao gost ostaje na starom gostu. Javno se prikazuje samo ime, ne prezime.

## 5. Pravila privatnosti i brisanje računa
- Stranica `/privatnost` je gotova. Postavi varijablu **`CONTACT_EMAIL`** (e-adresa za pitanja i zahtjeve igrača) u Vercelu; zadano je `nogometdokle@gmail.com`, varijabla ga nadjačava.
- Igrači sami brišu račun gumbom "Obriši moj račun" (`POST /api/me/delete`); briše profil, sesije, partije, odgovore i članstva.
  Liga koju je osnovao igrač ostaje ako ima drugih članova (vlasništvo prelazi na najstarijeg člana), inače se briše.
- Tekst pravila je predložak, nije pravni savjet: pročitaj ga i prilagodi (npr. dodaj ime operatera) prije šire objave.
