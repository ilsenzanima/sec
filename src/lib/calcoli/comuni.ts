/**
 * Pezzi in comune tra i calcoli (parete, controparete, controsoffitto).
 * Solo funzioni pure: nessuna UI, nessun database.
 */

/** Una riga della distinta materiali. */
export type Voce = {
  id: string;
  nome: string;
  quantita: number;
  unita: string;
  dettaglio?: string;
  /** Quante confezioni da ordinare, se la voce si vende a confezioni */
  confezione?: { descrizione: string; numero: number };
  /** true = valore stimato (non ricavato da una tabella del produttore) */
  stima?: boolean;
  /** Codice dell'articolo nel Magazzino, se la voce corrisponde a un articolo preciso */
  codice?: string;
};

export type LivelloFinitura = "Q1" | "Q2" | "Q3" | "Q4";

/** Arrotonda per eccesso ignorando errori minuscoli dei decimali (es. 5.0000000001). */
export const arrotondaSu = (n: number) => Math.ceil(n - 1e-9);

/** Arrotonda a 2 decimali per mostrare numeri puliti. */
export const arrotonda = (n: number) => Math.round(n * 100) / 100;

/**
 * Interpolazione lineare tra punti [x, y]; fuori dall'intervallo usa il punto più vicino.
 * I punti devono essere ordinati per x crescente.
 */
export function interpola(x: number, punti: [number, number][]): number {
  if (x <= punti[0][0]) return punti[0][1];
  const ultimo = punti[punti.length - 1];
  if (x >= ultimo[0]) return ultimo[1];
  for (let i = 1; i < punti.length; i++) {
    const [x1, y1] = punti[i];
    if (x <= x1) {
      const [x0, y0] = punti[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return ultimo[1];
}

/** Lunghezze commerciali delle viti per cartongesso (mm). */
export const LUNGHEZZE_VITI_MM = [25, 35, 45, 55, 70, 90];

/**
 * Lunghezza della vite: spessore da attraversare + almeno 1 cm
 * poi si sceglie la misura commerciale.
 */
export function lunghezzaViteMm(spessoreDaAttraversareMm: number): number {
  const minimo = spessoreDaAttraversareMm + 10;
  return LUNGHEZZE_VITI_MM.find((l) => l >= minimo - 1e-9) ?? 90;
}

/** Quantità di stucco/nastro per m² di FACCIA a vista (finitura Q2). */
export const CONSUMI_FINITURA = {
  /** 0,7 kg per m² di parete a 2 facce = 0,35 kg per faccia */
  stuccoKgMqFaccia: 0.35,
  /** 1,8 m per m² di parete a 2 facce = 0,9 m per faccia */
  nastroMMqFaccia: 0.9,
  /**
   * Rasatura completa (Q3: velo sottile, Q4: rasatura > 1 mm). STIME: nessun produttore
   * dà un valore; calcolato da un prodotto di rasatura tipico (~1 kg/m² per mm di spessore).
   */
  rasaturaKgMqFaccia: { Q1: 0, Q2: 0, Q3: 0.5, Q4: 1.5 } as Record<LivelloFinitura, number>,
};

export type OpzioniFinitura = {
  livello: LivelloFinitura;
  /** Se presente sostituisce il consumo di rasatura di default */
  rasaturaKgMq?: number | null;
  confezioneStuccoKg: number;
  confezioneNastroM: number;
  sfridoPercentuale: number;
  /** Se presenti sostituiscono i consumi di default (le "Regole" dell'operatore) */
  stuccoKgMqFaccia?: number;
  nastroMMqFaccia?: number;
  /** Codice dello stucco nel Magazzino */
  codiceStucco?: string;
  /** Codice del nastro per giunti nel Magazzino */
  codiceNastro?: string;
};

/** Stucco, nastro e rasatura per una superficie di facce a vista. */
export function calcolaFinitura(facceMq: number, o: OpzioniFinitura): Voce[] {
  const voci: Voce[] = [];
  const stuccoMq = o.stuccoKgMqFaccia ?? CONSUMI_FINITURA.stuccoKgMqFaccia;
  const nastroMq = o.nastroMMqFaccia ?? CONSUMI_FINITURA.nastroMMqFaccia;
  const stucco = facceMq * stuccoMq;
  const nastro = facceMq * nastroMq;
  const rasKg =
    o.rasaturaKgMq != null && Number.isFinite(o.rasaturaKgMq)
      ? o.rasaturaKgMq
      : CONSUMI_FINITURA.rasaturaKgMqFaccia[o.livello];
  const rasatura = facceMq * rasKg;
  const stuccoTot = stucco + rasatura;
  const ras = o.livello === "Q3" || o.livello === "Q4";

  voci.push({
    id: "stucco",
    nome: ras ? "Stucco per giunti e rasatura" : "Stucco per giunti",
    quantita: arrotonda(stuccoTot),
    unita: "kg",
    dettaglio: ras
      ? `giunti ${arrotonda(stucco)} kg + rasatura ${arrotonda(rasatura)} kg (rasatura stimata)`
      : `${stuccoMq} kg per m² di faccia (regola modificabile)`,
    confezione: {
      descrizione: `${o.confezioneStuccoKg} kg`,
      numero: arrotondaSu(stuccoTot / o.confezioneStuccoKg),
    },
    stima: ras,
    codice: o.codiceStucco,
  });
  voci.push({
    id: "nastro-giunti",
    nome: "Nastro per giunti",
    quantita: arrotonda(nastro),
    unita: "m",
    dettaglio: `${nastroMq} m per m² di faccia (regola modificabile)`,
    confezione: {
      descrizione: `rotolo da ${o.confezioneNastroM} m`,
      numero: arrotondaSu(nastro / o.confezioneNastroM),
    },
    codice: o.codiceNastro,
  });
  return voci;
}

/** Controlla che i numeri siano finiti e positivi; restituisce messaggi di errore. */
export function controllaPositivi(
  campi: { valore: number; nome: string }[],
): string[] {
  const errori: string[] = [];
  for (const { valore, nome } of campi) {
    if (!Number.isFinite(valore) || valore <= 0) {
      errori.push(`${nome} deve essere un numero maggiore di zero.`);
    }
  }
  return errori;
}
