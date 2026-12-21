import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { q } from "./db";

const COOKIE = "uid";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Me = { id: string; display_name: string };

// Gostujući korisnik: nasumični UUID u httpOnly cookieju. Kasnije ga zamjenjuje prijava Googlom.
export async function getUser(create = true): Promise<Me | null> {
  const jar = await cookies();
  const c = jar.get(COOKIE)?.value;
  if (c && UUID.test(c)) {
    const r = await q<Me>("select id, display_name from users where id = $1", [c]);
    if (r[0]) return r[0];
  }
  if (!create) return null;
  const id = randomUUID();
  const name = "Gost " + Math.floor(1000 + Math.random() * 9000);
  await q("insert into users(id, display_name) values ($1, $2)", [id, name]);
  jar.set(COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return { id, display_name: name };
}
