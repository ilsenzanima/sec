/**
 * Dati dei prodotti usati dai calcoli.
 *
 * Per ora i valori sono scritti qui (o inseriti a mano nella pagina).
 * In futuro arriveranno dal magazzino: basterà sostituire il contenuto di
 * `trovaLastra` con una chiamata all'API del magazzino, senza toccare i calcoli.
 */

import type { ParametriParete } from "./parete";

export type Lastra = {
  nome: string;
  /** Larghezza (m) */
  larghezzaM: number;
  /** Altezza (m) */
  altezzaM: number;
};

/** Lastra di esempio: 1,20 x 2,50 m = 3 mq (il valore di base usato finora). */
export const LASTRA_STANDARD: Lastra = {
  nome: "Lastra standard 1,20 x 2,50",
  larghezzaM: 1.2,
  altezzaM: 2.5,
};

export const superficieLastraMq = (l: Lastra) => l.larghezzaM * l.altezzaM;

/** Riempie i parametri della parete con i dati di una lastra del magazzino. */
export function parametriConLastra(
  base: ParametriParete,
  lastra: Lastra,
): ParametriParete {
  return { ...base, superficieLastraMq: superficieLastraMq(lastra) };
}

/** Qui in futuro: cerca la lastra nel magazzino (API). Per ora restituisce quella standard. */
export async function trovaLastra(_nome?: string): Promise<Lastra> {
  return LASTRA_STANDARD;
}
