/**
 * Prodotti usati dai calcoli, presi dal Magazzino.
 *
 * Oggi i dati arrivano da una copia degli articoli reali (`catalogo-magazzino.ts`).
 * Quando ci sarà la chiamata live al Magazzino basterà cambiare le funzioni di questo file,
 * senza toccare i calcoli.
 */

import {
  CODICE_LASTRA_STANDARD,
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
  /** Larghezza (m) */
  larghezzaM: number;
  /** Altezza (m) */
  altezzaM: number;
  /** Spessore (mm) */
  spessoreMm: number;
};

const fmtMm = (n: number) => String(n).replace(".", ",");

/** Lastre di cartongesso del Magazzino */
export const LASTRE_PREDEFINITE: Lastra[] = LASTRE_MAGAZZINO.map((l) => ({
  codice: l.codice,
  nome: `${l.nome} (${l.marca}) ${(l.larghezzaMm / 1000).toFixed(2).replace(".", ",")} x ${(l.lunghezzaMm / 1000).toFixed(2).replace(".", ",")} m, ${fmtMm(l.spessoreMm)} mm`,
  marca: l.marca,
  larghezzaM: l.larghezzaMm / 1000,
  altezzaM: l.lunghezzaMm / 1000,
  spessoreMm: l.spessoreMm,
}));

export const LASTRA_STANDARD: Lastra = LASTRE_PREDEFINITE.find((l) => l.codice === CODICE_LASTRA_STANDARD) ?? LASTRE_PREDEFINITE[0];

export const superficieLastraMq = (l: Lastra) => l.larghezzaM * l.altezzaM;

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

export { LANE_MAGAZZINO, STUCCO_MAGAZZINO } from "./catalogo-magazzino";
export type { LanaMagazzino } from "./catalogo-magazzino";
