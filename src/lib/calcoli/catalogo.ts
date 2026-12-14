/**
 * Prodotti usati dai calcoli, presi dal Magazzino.
 *
 * Oggi i dati arrivano da una copia degli articoli reali (`catalogo-magazzino.ts`).
 * Quando ci sarà la chiamata live al Magazzino basterà cambiare le funzioni di questo file,
 * senza toccare i calcoli.
 */

import {
  CODICE_LASTRA_STANDARD,
  GUARNIZIONE_MAGAZZINO,
  GUIDE_MAGAZZINO,
  LANE_MAGAZZINO,
  LASTRE_MAGAZZINO,
  MONTANTI_MAGAZZINO,
  VITI_MAGAZZINO,
  type BarraMagazzino,
  type LanaMagazzino,
} from "./catalogo-magazzino";

export type Lastra = {
  /** Codice dell'articolo nel Magazzino */
  codice: string;
  nome: string;
  marca: string;
  /** Larghezza (m); 0 se non è indicata nel Magazzino */
  larghezzaM: number;
  /** Altezza (m); 0 se non è indicata nel Magazzino */
  altezzaM: number;
  /** Spessore (mm); 0 se non è indicato nel Magazzino */
  spessoreMm: number;
};

export const superficieLastraMq = (l: Lastra) => l.larghezzaM * l.altezzaM;

const fmtMm = (n: number) => String(n).replace(".", ",");

/** Tutte le lastre del Magazzino (categoria "Lastre") */
export const LASTRE_PREDEFINITE: Lastra[] = LASTRE_MAGAZZINO.map((l) => ({
  codice: l.codice,
  nome:
    l.larghezzaMm && l.lunghezzaMm && l.spessoreMm
      ? `${l.nome} (${l.marca}) ${(l.larghezzaMm / 1000).toFixed(2).replace(".", ",")} x ${(l.lunghezzaMm / 1000).toFixed(2).replace(".", ",")} m, ${fmtMm(l.spessoreMm)} mm`
      : `${l.nome} (${l.marca}) - misure non indicate nel Magazzino`,
  marca: l.marca,
  larghezzaM: (l.larghezzaMm ?? 0) / 1000,
  altezzaM: (l.lunghezzaMm ?? 0) / 1000,
  spessoreMm: l.spessoreMm ?? 0,
}));

const normalizza = (t: string) => t.toLowerCase().replace(/,/g, ".").replace(/×/g, "x");

/**
 * Cerca tra le lastre: ogni parola scritta deve comparire nel codice, nel nome, nella marca, nello spessore
 * o nelle misure (es. "gyproc 12,5", "1200x2500", "2,5 m", "promat 15").
 */
export function cercaLastre(testo: string, lastre: Lastra[] = LASTRE_PREDEFINITE): Lastra[] {
  const parole = normalizza(testo).split(/\s+/).filter(Boolean);
  if (parole.length === 0) return lastre;
  return lastre.filter((l) => {
    const mm = `${Math.round(l.larghezzaM * 1000)}x${Math.round(l.altezzaM * 1000)}`;
    const m = `${l.larghezzaM}x${l.altezzaM}`;
    const sp = `${l.spessoreMm} mm`;
    const mq = `${Math.round(superficieLastraMq(l) * 100) / 100} mq`;
    const pagliaio = normalizza(`${l.codice} ${l.nome} ${l.marca} ${sp} ${mm} ${m} ${l.larghezzaM * 1000} ${l.altezzaM * 1000} ${l.altezzaM} ${mq}`);
    return parole.every((p) => pagliaio.includes(p));
  });
}

export const LASTRA_STANDARD: Lastra = LASTRE_PREDEFINITE.find((l) => l.codice === CODICE_LASTRA_STANDARD) ?? LASTRE_PREDEFINITE[0];


/** Elenco delle lastre del Magazzino. */
export async function elencoLastre(): Promise<Lastra[]> {
  return LASTRE_PREDEFINITE;
}

/** Cerca una lastra per codice; se non c'è restituisce quella standard. */
export async function trovaLastra(codice?: string): Promise<Lastra> {
  return LASTRE_PREDEFINITE.find((l) => l.codice === codice) ?? LASTRA_STANDARD;
}

/* ------------------------------------------------------------------ */
/* Profili, viti, lana                                                 */
/* ------------------------------------------------------------------ */

/** Barre di guida disponibili per la profondità (larghezza anima, mm) indicata */
export function barreGuida(larghezzaAnimaMm: number): BarraMagazzino[] {
  return GUIDE_MAGAZZINO[larghezzaAnimaMm]?.barre ?? [];
}

/** Barre di montante disponibili ("49x50", "74x50", "49x27"...) */
export function barreMontante(chiave: string): BarraMagazzino[] {
  return MONTANTI_MAGAZZINO[chiave] ?? [];
}

/** Codice della barra con la lunghezza indicata (se esiste) */
export function codiceBarra(barre: BarraMagazzino[], lunghezzaM: number): string | undefined {
  return barre.find((b) => Math.abs(b.lunghezzaM - lunghezzaM) < 1e-6)?.codice;
}

/** Lunghezze delle viti per cartongesso presenti nel Magazzino (mm) */
export const LUNGHEZZE_VITI_MAGAZZINO = VITI_MAGAZZINO.map((v) => v.lunghezzaMm);

export function articoloVite(lunghezzaMm: number) {
  return VITI_MAGAZZINO.find((v) => v.lunghezzaMm === lunghezzaMm);
}

/** Lane del Magazzino che stanno nello spessore disponibile, dalla più spessa */
export function laneCheStanno(spessoreMassimoMm: number): LanaMagazzino[] {
  return LANE_MAGAZZINO.filter((l) => l.spessoreMm <= spessoreMassimoMm + 1e-9).sort((a, b) => b.spessoreMm - a.spessoreMm);
}

/** Guarnizione delle guide: monoadesivo da 50 mm per guide fino a 50, da 70 mm oltre */
export function guarnizioneGuida(animaGuidaMm: number) {
  return animaGuidaMm <= 50 ? GUARNIZIONE_MAGAZZINO[0] : GUARNIZIONE_MAGAZZINO[1];
}

export { LANE_MAGAZZINO, STUCCO_MAGAZZINO, NASTRO_GIUNTI_MAGAZZINO } from "./catalogo-magazzino";
export type { LanaMagazzino } from "./catalogo-magazzino";
