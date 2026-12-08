// "Accedi con Magazzino": il progetto Supabase del Magazzino fa da server OAuth 2.1 / OpenID.
// Qui ci sono le funzioni comuni alle due route (start e callback).

export const COOKIE_OAUTH = "magazzino_oauth";

export function configMagazzino() {
  const url = process.env.MAGAZZINO_SUPABASE_URL;
  const clientId = process.env.MAGAZZINO_OAUTH_CLIENT_ID;
  const clientSecret = process.env.MAGAZZINO_OAUTH_CLIENT_SECRET;
  if (!url || !clientId || !clientSecret) return null;
  return { url: url.replace(/\/$/, ""), clientId, clientSecret };
}

// Indirizzo di ritorno: deve essere identico a quello registrato come "redirect URL" nel client
export function redirectUri(origin: string) {
  return `${origin}/auth/magazzino/callback`;
}

function base64url(bytes: Uint8Array) {
  return Buffer.from(bytes).toString("base64url");
}

export function casuale(n = 32) {
  return base64url(crypto.getRandomValues(new Uint8Array(n)));
}

// PKCE: il "challenge" è l'impronta SHA-256 del "verifier" segreto
export async function sfida(verifier: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(hash));
}

// Email finta e stabile per l'utente ombra in WebCAD: dipende solo dall'id del Magazzino,
// così non si confonde mai con un account personale con la stessa email reale.
export function emailOmbra(sub: string) {
  return `mag-${sub.toLowerCase()}@magazzino.invalid`;
}
