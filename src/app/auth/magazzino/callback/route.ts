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
  const errore = (motivo: string) => {
    const r = NextResponse.redirect(`${origin}/login?error=${motivo}`);
    r.cookies.delete({ name: COOKIE_OAUTH, path: "/auth/magazzino" });
    return r;
  };

  const cfg = configMagazzino();
  if (!cfg) return errore("magazzino_config");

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
    return errore("magazzino");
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
  if (!tokenRes.ok) return errore("magazzino");
  const token = (await tokenRes.json()) as { access_token?: string };
  if (!token.access_token) return errore("magazzino");

  // 2) Chi è? (UserInfo OpenID: sub = id utente del Magazzino)
  const infoRes = await fetch(`${cfg.url}/auth/v1/oauth/userinfo`, {
    headers: { Authorization: `Bearer ${token.access_token}` },
  });
  if (!infoRes.ok) return errore("magazzino");
  const info = (await infoRes.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    full_name?: string;
  };
  if (!info.sub) return errore("magazzino");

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
    return errore("magazzino");
  }

  // 4) Sessione: link magico generato dal server e consumato subito (nessuna email inviata)
  const { data: link, error: erroreLink } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  const hash = link?.properties?.hashed_token;
  if (erroreLink || !hash) return errore("magazzino");

  const supabase = await createClient();
  const { error: erroreSessione } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: hash,
  });
  if (erroreSessione) return errore("magazzino");

  const response = NextResponse.redirect(`${origin}/`);
  response.cookies.delete({ name: COOKIE_OAUTH, path: "/auth/magazzino" });
  return response;
}
