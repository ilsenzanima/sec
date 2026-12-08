import { createClient } from "@supabase/supabase-js";

// Client con chiave "service role" di WebCAD: SOLO lato server (route handler), mai nel browser.
// Serve a creare l'utente "ombra" di chi entra con il Magazzino.
export function createAdminClient() {
  const key = process.env.WEBCAD_SERVICE_ROLE_KEY;
  if (!key) throw new Error("WEBCAD_SERVICE_ROLE_KEY mancante");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
