import { NextResponse, type NextRequest } from "next/server";
import {
  COOKIE_OAUTH,
  casuale,
  configMagazzino,
  redirectUri,
  sfida,
} from "@/lib/magazzino-oauth";

// Passo 1: manda l'utente al Magazzino per accedere e dare il consenso
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const cfg = configMagazzino();
  if (!cfg) {
    return NextResponse.redirect(`${origin}/login?error=magazzino_config`);
  }

  const state = casuale();
  const verifier = casuale(48);

  const url = new URL(`${cfg.url}/auth/v1/oauth/authorize`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", redirectUri(origin));
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", await sfida(verifier));
  url.searchParams.set("code_challenge_method", "S256");

  const response = NextResponse.redirect(url);
  // Cookie breve, non leggibile da JavaScript: ci serve al ritorno per verificare state e PKCE
  response.cookies.set(COOKIE_OAUTH, JSON.stringify({ state, verifier }), {
    httpOnly: true,
    secure: origin.startsWith("https"),
    sameSite: "lax",
    path: "/auth/magazzino",
    maxAge: 600,
  });
  return response;
}
