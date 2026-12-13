/**
 * REGOLE: i parametri incerti del calcolo (consumi, interassi, default, confezioni) che l'operatore
 * può impostare e correggere a mano. Qui ci sono i valori di partenza, con l'origine di ciascuno.
 *
 * Solo dati e funzioni pure: la pagina salva le modifiche nel browser, la futura API le riceverà nella richiesta.
 */

import type { Sezione, TipoMontante } from "./dati";

export type Regole = {
  /** Profilo di partenza proposto, che l'operatore può cambiare nella scheda Composizione */
  profiloParete: Sezione;
  profiloControparete: TipoMontante;
  passoMontantiCm: number;
  sfridoPercentuale: number;

  /** Interasse delle viti sulle lastre, in cm */
  viteInterasseStratoSingoloCm: number;
  viteInterassePrimoStratoCm: number;
  viteInterasseStratoIntermedioCm: number;
  viteInterasseUltimoStratoCm: number;

  /** Consumi di finitura per m² di FACCIA a vista */
  stuccoKgMqFaccia: number;
  nastroGiuntiMMqFaccia: number;
  rasaturaQ3KgMqFaccia: number;
  rasaturaQ4KgMqFaccia: number;

  lunghezzaBarraGuidaM: number;
  interasseFissaggiGuideCm: number;
  riduzioneMontanteMm: number;

  confezioneVitiPezzi: number;
  confezioneStuccoKg: number;
  confezioneNastroM: number;
  confezioneGuarnizioneM: number;
};

export const REGOLE_DEFAULT: Regole = {
  profiloParete: "C75",
  profiloControparete: "C50",
  passoMontantiCm: 60,
  sfridoPercentuale: 5,
  viteInterasseStratoSingoloCm: 25,
  viteInterassePrimoStratoCm: 75,
  viteInterasseStratoIntermedioCm: 50,
  viteInterasseUltimoStratoCm: 25,
  stuccoKgMqFaccia: 0.35,
  nastroGiuntiMMqFaccia: 0.9,
  rasaturaQ3KgMqFaccia: 0.5,
  rasaturaQ4KgMqFaccia: 1.5,
  lunghezzaBarraGuidaM: 3,
  interasseFissaggiGuideCm: 50,
  riduzioneMontanteMm: 15,
  confezioneVitiPezzi: 1000,
  confezioneStuccoKg: 10,
  confezioneNastroM: 75,
  confezioneGuarnizioneM: 30,
};

export type DefinizioneRegola = {
  chiave: keyof Regole;
  gruppo: string;
  etichetta: string;
  unita?: string;
  /** Da dove viene il valore di partenza */
  origine: "manuale" | "stima" | "scelta";
  nota: string;
};

/** Come si presentano le regole nella pagina (gruppi, etichette, note sull'origine del valore) */
export const DEFINIZIONI_REGOLE: DefinizioneRegola[] = [
  { chiave: "passoMontantiCm", gruppo: "Struttura", etichetta: "Passo dei montanti", unita: "cm", origine: "scelta", nota: "Valore di partenza: l'altezza massima dipende da molti fattori, l'operatore lo rivede caso per caso." },
  { chiave: "profiloParete", gruppo: "Struttura", etichetta: "Profilo di partenza delle pareti", origine: "scelta", nota: "Proposto nella scheda Composizione, si cambia a ogni calcolo." },
  { chiave: "profiloControparete", gruppo: "Struttura", etichetta: "Profilo di partenza delle contropareti", origine: "scelta", nota: "Con il 49x27 si usa la guida 28x30." },
  { chiave: "riduzioneMontanteMm", gruppo: "Struttura", etichetta: "Riduzione del montante", unita: "mm", origine: "manuale", nota: "Il montante si taglia più corto per entrare nelle guide." },
  { chiave: "lunghezzaBarraGuidaM", gruppo: "Struttura", etichetta: "Barra di guida", unita: "m", origine: "scelta", nota: "A Magazzino le guide sono da 3 e da 4 m." },
  { chiave: "interasseFissaggiGuideCm", gruppo: "Struttura", etichetta: "Interasse fissaggi delle guide", unita: "cm", origine: "stima", nota: "Un tassello ogni 50 cm circa." },
  { chiave: "sfridoPercentuale", gruppo: "Scarti e confezioni", etichetta: "Sfrido su lastre, lana e viti", unita: "%", origine: "scelta", nota: "0 = nessuno." },
  { chiave: "confezioneVitiPezzi", gruppo: "Scarti e confezioni", etichetta: "Viti per confezione", unita: "pz", origine: "manuale", nota: "" },
  { chiave: "confezioneStuccoKg", gruppo: "Scarti e confezioni", etichetta: "Stucco per confezione", unita: "kg", origine: "manuale", nota: "Sacchi da 5, 10 e 25 kg." },
  { chiave: "confezioneNastroM", gruppo: "Scarti e confezioni", etichetta: "Rotolo di nastro giunti", unita: "m", origine: "manuale", nota: "Nastro in carta microforata da 23, 75 o 150 m." },
  { chiave: "confezioneGuarnizioneM", gruppo: "Scarti e confezioni", etichetta: "Rotolo di guarnizione", unita: "m", origine: "manuale", nota: "" },
  { chiave: "viteInterasseStratoSingoloCm", gruppo: "Viti sulle lastre", etichetta: "Interasse viti, strato singolo", unita: "cm", origine: "stima", nota: "Il manuale lo mostra solo in una foto: 25 cm è un valore prudente." },
  { chiave: "viteInterassePrimoStratoCm", gruppo: "Viti sulle lastre", etichetta: "Interasse viti, primo strato (con più strati)", unita: "cm", origine: "manuale", nota: "Fino a 75 cm secondo il manuale." },
  { chiave: "viteInterasseStratoIntermedioCm", gruppo: "Viti sulle lastre", etichetta: "Interasse viti, strato intermedio (3 o più strati)", unita: "cm", origine: "manuale", nota: "50 cm con il triplo strato." },
  { chiave: "viteInterasseUltimoStratoCm", gruppo: "Viti sulle lastre", etichetta: "Interasse viti, ultimo strato (con più strati)", unita: "cm", origine: "manuale", nota: "25 cm secondo il manuale." },
  { chiave: "stuccoKgMqFaccia", gruppo: "Stucco e nastro", etichetta: "Stucco dei giunti, per m² di faccia", unita: "kg", origine: "manuale", nota: "Memento Siniat: 0,7 kg per m² di parete a 2 facce, finitura Q2. Il manuale La stuccatura non è disponibile." },
  { chiave: "nastroGiuntiMMqFaccia", gruppo: "Stucco e nastro", etichetta: "Nastro giunti, per m² di faccia", unita: "m", origine: "manuale", nota: "Memento Siniat: 1,8 m per m² di parete a 2 facce. Il Manuale del posatore dà 3 m: valori diversi tra i due." },
  { chiave: "rasaturaQ3KgMqFaccia", gruppo: "Stucco e nastro", etichetta: "Rasatura Q3, per m² di faccia", unita: "kg", origine: "stima", nota: "Non è in nessun manuale." },
  { chiave: "rasaturaQ4KgMqFaccia", gruppo: "Stucco e nastro", etichetta: "Rasatura Q4, per m² di faccia", unita: "kg", origine: "stima", nota: "Non è in nessun manuale." },
];

/** Unisce le regole salvate (anche parziali o non valide) con i valori di partenza */
export function regoleComplete(parziali: Partial<Record<keyof Regole, unknown>> | null | undefined): Regole {
  const out: Regole = { ...REGOLE_DEFAULT };
  if (!parziali) return out;
  const profili = ["C50", "C75", "C100", "C150", "M49x27"];
  for (const k of Object.keys(REGOLE_DEFAULT) as (keyof Regole)[]) {
    const v = parziali[k];
    if (k === "profiloParete") {
      if (typeof v === "string" && profili.slice(0, 4).includes(v)) out[k] = v as Regole["profiloParete"];
    } else if (k === "profiloControparete") {
      if (typeof v === "string" && profili.includes(v)) out[k] = v as Regole["profiloControparete"];
    } else if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
      (out[k] as number) = v;
    }
  }
  return out;
}

/** Interasse delle viti (cm) per lo strato `n` (1 = il più vicino alla struttura) su `strati` */
export function interasseVitiCm(r: Regole, n: number, strati: number): number {
  if (strati <= 1) return r.viteInterasseStratoSingoloCm;
  if (n === 1) return r.viteInterassePrimoStratoCm;
  if (n === strati) return r.viteInterasseUltimoStratoCm;
  return r.viteInterasseStratoIntermedioCm;
}
