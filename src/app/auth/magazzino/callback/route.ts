import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  COOKIE_OAUTH,
  configMagazzino,
  emailOmbra,
  redirectUri,
} from "@/lib/magazzino-oauth";

// Passo 2: il Magazzino ci rimanda qui con un codice. Lo scambiamo (lato server, con il segreto),
// scopriamo chi è l'utente e apriamo una sessione normale su WebCAD.
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  // Scrive nei log di Vercel DOVE si è fermato l'accesso (mai segreti, token o codici)
  const errore = (motivo: string, passo = "?", dettaglio = "") => {
    console.error(`[accedi-con-magazzino] fallito al passo "${passo}" ${dettaglio}`.trim());
    const r = NextResponse.redirect(`${origin}/login?error=${motivo}`);
    r.cookies.delete({ name: COOKIE_OAUTH, path: "/auth/magazzino" });
    return r;
  };

  const cfg = configMagazzino();
  if (!cfg) return errore("magazzino_config", "config");

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return errore("magazzino_negato");
  const code = params.get("code");
  const state = params.get("state");

  // Controllo state (anti-CSRF) e recupero del verifier PKCE
  let salvato: { state: string; verifier: string } | null = null;
  try {
    salvato = JSON.parse(request.cookies.get(COOKIE_OAUTH)?.value ?? "");
  } catch {
    salvato = null;
  }
  if (!code || !state || !salvato || salvato.state !== state) {
    return errore(
      "magazzino",
      "state",
      `(codice:${!!code} state:${!!state} cookie:${!!salvato} uguale:${salvato?.state === state})`
    );
  }

  // 1) Scambio codice -> token (client confidenziale, segreto in Basic auth)
  const tokenRes = await fetch(`${cfg.url}/auth/v1/oauth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization:
        "Basic " +
        Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64"),
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(origin),
      code_verifier: salvato.verifier,
    }),
  });
  if (!tokenRes.ok) {
    const t = await tokenRes.text().catch(() => "");
    return errore("magazzino", "scambio codice", `(HTTP ${tokenRes.status}) ${t.slice(0, 200)}`);
  }
  const token = (await tokenRes.json()) as { access_token?: string };
  if (!token.access_token) return errore("magazzino", "scambio codice", "(manca access_token)");

  // 2) Chi è? (UserInfo OpenID: sub = id utente del Magazzino)
  const infoRes = await fetch(`${cfg.url}/auth/v1/oauth/userinfo`, {
    headers: { Authorization: `Bearer ${token.access_token}` },
  });
  if (!infoRes.ok) return errore("magazzino", "userinfo", `(HTTP ${infoRes.status})`);
  const info = (await infoRes.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    full_name?: string;
  };
  if (!info.sub) return errore("magazzino", "userinfo", "(manca sub)");

  // 3) Utente ombra in WebCAD (creato la prima volta, poi riusato)
  const admin = createAdminClient();
  const email = emailOmbra(info.sub);
  const { error: erroreCrea } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: {
      origine: "magazzino",
      magazzino_sub: info.sub,
      magazzino_email: info.email ?? null,
      nome: info.name ?? info.full_name ?? null,
    },
  });
  // "già esistente" è normale dalla seconda volta in poi
  if (erroreCrea && !/already|exists|registered/i.test(erroreCrea.message)) {
    return errore("magazzino", "crea utente ombra", `(${erroreCrea.message})`);
  }

  // 4) Sessione: link magico generato dal server e consumato subito (nessuna email inviata)
  const { data: link, error: erroreLink } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  const hash = link?.properties?.hashed_token;
  if (erroreLink || !hash) return errore("magazzino", "link di sessione", `(${erroreLink?.message ?? "manca hash"})`);

  const supabase = await createClient();
  const { error: erroreSessione } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: hash,
  });
  if (erroreSessione) return errore("magazzino", "apertura sessione", `(${erroreSessione.message})`);

  const response = NextResponse.redirect(`${origin}/`);
  response.cookies.delete({ name: COOKIE_OAUTH, path: "/auth/magazzino" });
  return response;
}
