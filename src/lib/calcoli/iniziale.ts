// Misure di partenza passate dall'indirizzo (es. dalla vista planimetria): solo numeri positivi, in metri.
export type ApertureIniziali = { tipo: "porta" | "finestra"; larghezza: string; altezza: string; quota: string; quantita: string }[];
export type MisureIniziali = { larghezza?: string; altezza?: string; altezzaFine?: string; lunghezza?: string; aperture?: ApertureIniziali };

const positivo = (v: string | undefined, max = 1000) => {
  const n = Number((v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < max ? String(Math.round(n * 100) / 100) : null;
};

// "aperture" = "porta:0.9:2.1:0|finestra:1.2:1.2:0.9" (tipo:larghezza:altezza:davanzale), al massimo 20
export function misureValide(m: Record<string, string | undefined>): MisureIniziali {
  const out: MisureIniziali = {};
  for (const k of ["larghezza", "altezza", "altezzaFine", "lunghezza"] as const) {
    const v = positivo(m[k]);
    if (v) out[k] = v;
  }
  if (m.aperture) {
    const lista: ApertureIniziali = [];
    for (const pezzo of m.aperture.split("|").slice(0, 20)) {
      const [tipo, l, a, q] = pezzo.split(":");
      const larg = positivo(l, 20);
      const alt = positivo(a, 20);
      if ((tipo === "porta" || tipo === "finestra") && larg && alt) {
        lista.push({ tipo, larghezza: larg, altezza: alt, quota: tipo === "finestra" ? positivo(q, 20) ?? "0.9" : "0", quantita: "1" });
      }
    }
    if (lista.length) out.aperture = lista;
  }
  return out;
}
