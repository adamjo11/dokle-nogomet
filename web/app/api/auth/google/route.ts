import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { AUTH_URL, appOrigin, googleConfigured, newPkce, redirectUri } from "@/lib/google";

export async function GET(req: Request) {
  const home = appOrigin(req);
  if (!googleConfigured()) return NextResponse.redirect(`${home}/?auth=unavailable`);

  const { state, verifier, challenge } = newPkce();
  (await cookies()).set("oauth", `${state}.${verifier}`, {
    httpOnly: true,
    sameSite: "lax", // mora biti lax: Google nas vraća običnim preusmjeravanjem
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth",
    maxAge: 600,
  });

  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(req),
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return NextResponse.redirect(url.toString());
}
