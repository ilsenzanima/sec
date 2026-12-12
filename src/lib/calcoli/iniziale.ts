// Misure di partenza passate dall'indirizzo (es. dalla vista planimetria): solo numeri positivi, in metri.
export type MisureIniziali = { larghezza?: string; altezza?: string; lunghezza?: string };

export function misureValide(m: Record<string, string | undefined>): MisureIniziali {
  const out: MisureIniziali = {};
  for (const k of ["larghezza", "altezza", "lunghezza"] as const) {
    const n = Number((m[k] ?? "").replace(",", "."));
    if (Number.isFinite(n) && n > 0 && n < 1000) out[k] = String(Math.round(n * 100) / 100);
  }
  return out;
}
