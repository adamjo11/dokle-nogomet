import { createHash, randomBytes } from "node:crypto";

// Adrese se mogu zamijeniti samo izvan Vercela (lokalni test s lažnim Googleom).
const onVercel = Boolean(process.env.VERCEL);
const env = (k: string, def: string) => (onVercel ? def : process.env[k] || def);

export const AUTH_URL = env("GOOGLE_AUTH_URL", "https://accounts.google.com/o/oauth2/v2/auth");
export const TOKEN_URL = env("GOOGLE_TOKEN_URL", "https://oauth2.googleapis.com/token");
export const USERINFO_URL = env("GOOGLE_USERINFO_URL", "https://openidconnect.googleapis.com/v1/userinfo");

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function appOrigin(req: Request): string {
  const fixed = process.env.APP_URL?.trim().replace(/\/+$/, "");
  return fixed || new URL(req.url).origin;
}

export const redirectUri = (req: Request) => `${appOrigin(req)}/api/auth/google/callback`;

export function newPkce() {
  const state = randomBytes(16).toString("hex");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { state, verifier, challenge };
}
