import { cookies } from "next/headers";
import { q } from "./db";

const SID = "sid";
const LEGACY = "uid"; // stari gostujući cookie (ID korisnika); jednokratno se pretvara u sesiju
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_AGE = 60 * 60 * 24 * 30;

export type Me = { id: string; display_name: string; email: string | null; signedIn: boolean };
type Row = { id: string; display_name: string; email: string | null; google_sub: string | null };
const toMe = (r: Row): Me => ({ id: r.id, display_name: r.display_name, email: r.email, signedIn: r.google_sub !== null });

export async function createSession(userId: string) {
  const jar = await cookies();
  // rotacija: stara sesija ovog preglednika prestaje važiti (sprječava fiksaciju sesije pri prijavi)
  const old = jar.get(SID)?.value;
  if (old && UUID.test(old)) await q("delete from sessions where id = $1", [old]);
  const [s] = await q<{ id: string }>("insert into sessions(user_id) values ($1) returning id", [userId]);
  jar.set(SID, s.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
  jar.delete(LEGACY);
}

export async function destroySession() {
  const jar = await cookies();
  const sid = jar.get(SID)?.value;
  if (sid && UUID.test(sid)) await q("delete from sessions where id = $1", [sid]);
  jar.delete(SID);
  jar.delete(LEGACY);
}

// Trenutni korisnik. create=true: ako nema sesije, napravi gosta (ime "Gost 1234") i sesiju.
export async function getUser(create = true): Promise<Me | null> {
  const jar = await cookies();

  const sid = jar.get(SID)?.value;
  if (sid && UUID.test(sid)) {
    const r = await q<Row>(
      `select u.id, u.display_name, u.email, u.google_sub
         from sessions s join users u on u.id = s.user_id
        where s.id = $1 and s.expires_at > now()`,
      [sid],
    );
    if (r[0]) return toMe(r[0]);
  }

  // prijelaz sa starog cookieja: samo za goste, nikad za Google račune
  const legacy = jar.get(LEGACY)?.value;
  if (legacy && UUID.test(legacy)) {
    const r = await q<Row>("select id, display_name, email, google_sub from users where id = $1 and google_sub is null", [legacy]);
    if (r[0]) {
      if (!create) return toMe(r[0]);
      await createSession(r[0].id);
      return toMe(r[0]);
    }
  }

  if (!create) return null;
  const name = "Gost " + Math.floor(1000 + Math.random() * 9000);
  const [u] = await q<{ id: string }>("insert into users(display_name) values ($1) returning id", [name]);
  await createSession(u.id);
  return { id: u.id, display_name: name, email: null, signedIn: false };
}
