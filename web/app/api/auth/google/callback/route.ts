import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { timingSafeEqual } from "node:crypto";
import { q } from "@/lib/db";
import { TOKEN_URL, USERINFO_URL, appOrigin, googleConfigured, redirectUri } from "@/lib/google";
import { createSession, getUser } from "@/lib/session";

type Profile = { sub?: string; email?: string; email_verified?: boolean; name?: string; given_name?: string };

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(req: Request) {
  const home = appOrigin(req);
  const fail = (why: string) => NextResponse.redirect(`${home}/?auth=${why}`);
  if (!googleConfigured()) return fail("unavailable");

  const url = new URL(req.url);
  const jar = await cookies();
  const saved = jar.get("oauth")?.value ?? "";
  jar.set("oauth", "", { path: "/api/auth", maxAge: 0 }); // jednokratno; put mora biti isti kao pri postavljanju
  const [state, verifier] = saved.split(".");
  const code = url.searchParams.get("code");
  const gotState = url.searchParams.get("state") ?? "";

  if (url.searchParams.get("error")) return fail("cancelled");
  if (!state || !verifier || !code || !same(state, gotState)) return fail("failed");

  try {
    const tr = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri(req),
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
    });
    if (!tr.ok) { console.error("google token:", tr.status); return fail("failed"); }
    const tok = (await tr.json()) as { access_token?: string };
    if (!tok.access_token) return fail("failed");

    const pr = await fetch(USERINFO_URL, { headers: { Authorization: `Bearer ${tok.access_token}` } });
    if (!pr.ok) { console.error("google userinfo:", pr.status); return fail("failed"); }
    const p = (await pr.json()) as Profile;
    if (!p.sub || !p.email || p.email_verified !== true) return fail("unverified");

    // javno se prikazuje samo ime (ne prezime); igrač ga može promijeniti
    const shown = (p.given_name || p.name?.split(" ")[0] || "Igrač").slice(0, 24);

    const existing = await q<{ id: string }>("select id from users where google_sub = $1", [p.sub]);
    let userId: string;
    if (existing[0]) {
      userId = existing[0].id;
    } else {
      const guest = await getUser(false); // postojeći gost se povezuje, da ne izgubi današnju partiju i lige
      if (guest && !guest.signedIn) {
        await q(
          `update users set google_sub = $1, email = $2,
                  display_name = case when display_name like 'Gost %' then $3 else display_name end
            where id = $4 and google_sub is null`,
          [p.sub, p.email, shown, guest.id],
        );
        userId = guest.id;
      } else {
        const [u] = await q<{ id: string }>(
          "insert into users(google_sub, email, display_name) values ($1, $2, $3) returning id",
          [p.sub, p.email, shown],
        );
        userId = u.id;
      }
    }
    await createSession(userId);
    return NextResponse.redirect(`${home}/?auth=ok`);
  } catch (e) {
    console.error("google callback:", e instanceof Error ? e.message : e);
    return fail("failed");
  }
}
