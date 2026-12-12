// Nome da mostrare in basso a sinistra (menu) al posto dell'email interna.
//
// Chi entra con "Accedi con Magazzino" ha in WebCAD un utente "ombra" con email finta
// (mag-<id>@magazzino.invalid): serve solo al sistema e non va mai mostrata.
// Mostriamo, in ordine: il nome dal Magazzino, l'email vera del Magazzino, un testo neutro.

type UtenteMinimo = {
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
};

function testo(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

export function nomeUtente(user: UtenteMinimo): string {
  const meta = user.user_metadata ?? {};
  const daMagazzino = testo(meta.nome) ?? testo(meta.magazzino_email);
  if (daMagazzino) return daMagazzino;

  const email = testo(user.email);
  // Email finta di sistema: non è un nome vero
  if (email && !email.toLowerCase().endsWith(".invalid")) return email;
  return "Utente Magazzino";
}
