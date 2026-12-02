/**
 * Dati dei prodotti usati dai calcoli.
 *
 * Per ora i valori sono scritti qui (o inseriti a mano nella pagina).
 * In futuro arriveranno dal magazzino: basterà sostituire il contenuto di
 * `elencoLastre` / `trovaLastra` con una chiamata all'API del magazzino,
 * senza toccare i calcoli.
 */

export type Lastra = {
  nome: string;
  /** Larghezza (m) */
  larghezzaM: number;
  /** Altezza (m) */
  altezzaM: number;
  /** Spessore (mm) */
  spessoreMm: number;
};

export const LASTRA_STANDARD: Lastra = {
  nome: "Standard 1,20 x 2,50 m, 12,5 mm",
  larghezzaM: 1.2,
  altezzaM: 2.5,
  spessoreMm: 12.5,
};

/** Lastre di esempio: potranno arrivare dal magazzino. */
export const LASTRE_PREDEFINITE: Lastra[] = [
  LASTRA_STANDARD,
  { nome: "1,20 x 2,00 m, 12,5 mm", larghezzaM: 1.2, altezzaM: 2.0, spessoreMm: 12.5 },
  { nome: "1,20 x 3,00 m, 12,5 mm", larghezzaM: 1.2, altezzaM: 3.0, spessoreMm: 12.5 },
  { nome: "1,20 x 2,50 m, 15 mm", larghezzaM: 1.2, altezzaM: 2.5, spessoreMm: 15 },
  { nome: "1,20 x 2,50 m, 18 mm", larghezzaM: 1.2, altezzaM: 2.5, spessoreMm: 18 },
];

export const superficieLastraMq = (l: Lastra) => l.larghezzaM * l.altezzaM;

/** Qui in futuro: elenco delle lastre del magazzino (API). Per ora restituisce quelle di esempio. */
export async function elencoLastre(): Promise<Lastra[]> {
  return LASTRE_PREDEFINITE;
}

/** Qui in futuro: cerca la lastra nel magazzino (API). Per ora restituisce quella standard. */
export async function trovaLastra(_nome?: string): Promise<Lastra> {
  return LASTRA_STANDARD;
}
