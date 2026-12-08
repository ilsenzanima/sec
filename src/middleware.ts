import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Gira prima di ogni pagina: aggiorna la sessione e protegge le rotte
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options: CookieOptions }[]
        ) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getUser() verifica davvero il token con Supabase (più sicuro di getSession)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isLoginPage = request.nextUrl.pathname === "/login";
  // Le route di "Accedi con Magazzino" devono funzionare senza essere già loggati
  const isAuthMagazzino = request.nextUrl.pathname.startsWith("/auth/magazzino");

  // Non loggato e non sulla pagina di login -> vai al login
  if (!user && !isLoginPage && !isAuthMagazzino) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Già loggato e sulla pagina di login -> vai alla dashboard
  if (user && isLoginPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    // Tutte le rotte tranne file statici, immagini e la cartella /app/ (APK e version.json: devono
    // essere scaricabili dall'app senza login)
    "/((?!_next/static|_next/image|favicon.ico|app/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
