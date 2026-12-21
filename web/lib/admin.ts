import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE = "admin";

// Vrijednost cookieja je HMAC tajne; sama tajna nikad ne ide u cookie.
function sessionValue(secret: string): string {
  return createHmac("sha256", secret).update("do-finala-admin-session").digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function adminConfigured(): boolean {
  return (process.env.ADMIN_TOKEN ?? "").length >= 12;
}

export function checkToken(token: string): boolean {
  const secret = process.env.ADMIN_TOKEN ?? "";
  return adminConfigured() && safeEqual(sessionValue(token), sessionValue(secret));
}

export async function setAdminCookie() {
  const jar = await cookies();
  jar.set(COOKIE, sessionValue(process.env.ADMIN_TOKEN ?? ""), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
}

export async function isAdmin(): Promise<boolean> {
  if (!adminConfigured()) return false;
  const c = (await cookies()).get(COOKIE)?.value ?? "";
  return safeEqual(c, sessionValue(process.env.ADMIN_TOKEN ?? ""));
}
