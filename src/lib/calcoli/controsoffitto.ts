/**
 * Calcolo materiali per un controsoffitto in cartongesso (a orditura singola o doppia).
 * Solo funzioni pure, pronte per essere esposte via API.
 *
 * Fonti: schede tecniche di posa (interassi per classe di carico, consumi per m²). Il peso del rivestimento è una STIMA (il grafico della scheda non è leggibile).
 */

import {
  CLASSI_CARICO,
  PENDINI_SINGOLA_MM,
  PENDINI_DOPPIA_MM,
  type ClasseCarico,
} from "./dati";
import {
  arrotonda,
  arrotondaSu,
  calcolaFinitura,
  controllaPositivi,
  lunghezzaViteMm,
  type LivelloFinitura,
  type Voce,
} from "./comuni";

export type SistemaControsoffitto = "singola" | "doppia";

export type ParametriControsoffitto = {
  sistema: SistemaControsoffitto;
  larghezza: number;
  lunghezza: number;
  stratiLastre: number;
  spessoreLastraMm: number;
  superficieLastraMq: number;
  sfridoPercentuale: number;
  /** Carichi aggiuntivi (isolante, faretti, impianti) in kg/m² */
  sovraccaricoKgMq: number;
  /** Interasse profili secondari c (mm): null = 500 */
  interasseSecondariMm: number | null;
  /** doppia orditura: interasse profili primari b (mm): null = automatico */
  interassePrimariMm: number | null;
  /** Distanza pendini a (mm): null = automatica dalla tabella */
  distanzaPendiniMm: number | null;
  lunghezzaBarraProfiloM: number;
  livelloFinitura: LivelloFinitura;
  rasaturaKgMq: number | null;
  confezioneVitiPezzi: number;
  confezioneStuccoKg: number;
  confezioneNastroM: number;
  confezioneGuarnizioneM: number;
};

export const PARAMETRI_CONTROSOFFITTO_DEFAULT: ParametriControsoffitto = {
  sistema: "singola",
  larghezza: 4,
  lunghezza: 5,
  stratiLastre: 1,
  spessoreLastraMm: 12.5,
  superficieLastraMq: 3,
  sfridoPercentuale: 5,
  sovraccaricoKgMq: 0,
  interasseSecondariMm: null,
  interassePrimariMm: null,
  distanzaPendiniMm: null,
  lunghezzaBarraProfiloM: 3,
  livelloFinitura: "Q2",
  rasaturaKgMq: null,
  confezioneVitiPezzi: 1000,
  confezioneStuccoKg: 10,
  confezioneNastroM: 75,
  confezioneGuarnizioneM: 30,
};

/** Peso del rivestimento + struttura, kg/m² [STIMA: ~0,68 kg/m² per mm di lastra + 2,5 di struttura]. */
export function pesoControsoffittoKgMq(p: Pick<ParametriControsoffitto, "stratiLastre" | "spessoreLastraMm" | "sovraccaricoKgMq">): number {
  return p.stratiLastre * p.spessoreLastraMm * 0.68 + 2.5 + p.sovraccaricoKgMq;
}

/** Classe di carico (kg/m²) più piccola che contiene il peso, o null se supera 65. */
export function classeDiCarico(pesoKgMq: number): ClasseCarico | null {
  return CLASSI_CARICO.find((c) => pesoKgMq <= c + 1e-9) ?? null;
}

export function validaParametriControsoffitto(p: ParametriControsoffitto): string[] {
  const errori = controllaPositivi([
    { valore: p.larghezza, nome: "La larghezza" },
    { valore: p.lunghezza, nome: "La lunghezza" },
    { valore: p.spessoreLastraMm, nome: "Lo spessore della lastra" },
    { valore: p.superficieLastraMq, nome: "La superficie della lastra" },
    { valore: p.lunghezzaBarraProfiloM, nome: "La lunghezza della barra dei profili" },
    { valore: p.confezioneVitiPezzi, nome: "La confezione delle viti" },
    { valore: p.confezioneStuccoKg, nome: "La confezione dello stucco" },
    { valore: p.confezioneNastroM, nome: "Il rotolo di nastro" },
    { valore: p.confezioneGuarnizioneM, nome: "Il rotolo di guarnizione" },
  ]);
  if (!Number.isInteger(p.stratiLastre) || p.stratiLastre < 1) errori.push("Gli strati di lastre devono essere almeno 1.");
  if (!Number.isFinite(p.sfridoPercentuale) || p.sfridoPercentuale < 0) errori.push("Lo sfrido non può essere negativo.");
  if (!Number.isFinite(p.sovraccaricoKgMq) || p.sovraccaricoKgMq < 0) errori.push("Il sovraccarico non può essere negativo.");
  for (const [v, n] of [
    [p.interasseSecondariMm, "L'interasse dei profili secondari"],
    [p.interassePrimariMm, "L'interasse dei profili primari"],
    [p.distanzaPendiniMm, "La distanza dei pendini"],
  ] as [number | null, string][]) {
    if (v !== null && (!Number.isFinite(v) || v <= 0)) errori.push(`${n} deve essere maggiore di zero (o vuoto per il valore automatico).`);
  }
  if (p.rasaturaKgMq !== null && (!Number.isFinite(p.rasaturaKgMq) || p.rasaturaKgMq < 0)) errori.push("Il consumo di rasatura non può essere negativo.");
  return errori;
}

/** Distanza pendini (mm) per orditura singola data la classe e l'interasse dei profili c (mm). */
export function pendiniSingola(classe: ClasseCarico, cMm: number): { a: number; fuoriTabella: boolean } {
  const idx = CLASSI_CARICO.indexOf(classe);
  if (cMm <= 400) return { a: PENDINI_SINGOLA_MM[400][idx], fuoriTabella: false };
  if (cMm <= 500) return { a: PENDINI_SINGOLA_MM[500][idx], fuoriTabella: false };
  return { a: PENDINI_SINGOLA_MM[500][idx], fuoriTabella: true };
}

/** doppia orditura: dato b e la classe, distanza pendini a. Usa la riga con b >= quello scelto (più prudente). */
export function pendiniDoppia(classe: ClasseCarico, bMm: number): { a: number | null; bUsato: number; fuoriTabella: boolean } {
  const idx = CLASSI_CARICO.indexOf(classe);
  const riga = PENDINI_DOPPIA_MM.find((r) => r.b >= bMm - 1e-9);
  if (!riga) return { a: null, bUsato: bMm, fuoriTabella: true };
  return { a: riga.a[idx], bUsato: riga.b, fuoriTabella: false };
}

/** doppia orditura: il b più largo ammesso per la classe (meno profili primari). */
export function primariAutomaticoDoppia(classe: ClasseCarico): number {
  const idx = CLASSI_CARICO.indexOf(classe);
  return Math.max(...PENDINI_DOPPIA_MM.filter((r) => r.a[idx] !== null).map((r) => r.b));
}

export type RisultatoControsoffitto = {
  superficieMq: number;
  pesoStimatoKgMq: number;
  classeCarico: ClasseCarico | null;
  interassi: {
    secondariMm: number;
    primariMm: number | null;
    pendiniMm: number;
    automaticoPrimari: boolean;
    automaticoPendini: boolean;
  };
  voci: Voce[];
  avvisi: string[];
};

export function calcolaControsoffitto(p: ParametriControsoffitto): RisultatoControsoffitto {
  const errori = validaParametriControsoffitto(p);
  if (errori.length > 0) throw new Error(errori.join(" "));

  const avvisi: string[] = [];
  const voci: Voce[] = [];
  const area = p.larghezza * p.lunghezza;
  const perimetro = 2 * (p.larghezza + p.lunghezza);
  const sfr = 1 + p.sfridoPercentuale / 100;

  const peso = pesoControsoffittoKgMq(p);
  const classe = classeDiCarico(peso);
  if (classe === null) {
    avvisi.push(`Peso stimato ${arrotonda(peso)} kg/m²: oltre la classe massima di 65 kg/m² delle tabelle. Serve un dimensionamento specifico.`);
  }
  const classeUsata: ClasseCarico = classe ?? 65;

  const cMm = p.interasseSecondariMm ?? 500;
  if (cMm > 500) avvisi.push("Interasse dei profili secondari oltre 500 mm: non è nelle tabelle tecniche (600 mm è sconsigliato). Uso i valori dei 500 mm.");
  if (cMm > 500 || cMm <= 0) { /* già segnalato */ }

  let aMm: number;
  let bMm: number | null = null;
  const automaticoPrimari = p.interassePrimariMm === null && p.sistema === "doppia";
  const automaticoPendini = p.distanzaPendiniMm === null;

  if (p.sistema === "singola") {
    const r = pendiniSingola(classeUsata, cMm);
    aMm = p.distanzaPendiniMm ?? r.a;
  } else {
    bMm = p.interassePrimariMm ?? primariAutomaticoDoppia(classeUsata);
    const r = pendiniDoppia(classeUsata, bMm);
    if (r.fuoriTabella) {
      avvisi.push("Interasse dei profili primari oltre 1200 mm: fuori dalle tabelle tecniche.");
      aMm = p.distanzaPendiniMm ?? 900;
    } else if (r.a === null) {
      avvisi.push(`Con classe di carico ${classeUsata} kg/m² l'interasse primari di ${bMm} mm non è ammesso dalla tabella doppia orditura: scegline uno più stretto.`);
      aMm = p.distanzaPendiniMm ?? 750;
    } else {
      aMm = p.distanzaPendiniMm ?? r.a;
      if (r.bUsato !== bMm) avvisi.push(`Interasse primari ${bMm} mm non in tabella: uso la riga da ${r.bUsato} mm (più prudente).`);
    }
  }

  // se l'utente ha forzato la distanza pendini oltre la tabella, avvisa
  if (!automaticoPendini) {
    const ref = p.sistema === "singola" ? pendiniSingola(classeUsata, cMm).a : (pendiniDoppia(classeUsata, bMm as number).a ?? 0);
    if (ref > 0 && aMm > ref + 1e-9) {
      avvisi.push(`La distanza dei pendini scelta (${aMm} mm) supera il massimo della tabella (${ref} mm) per questa classe di carico.`);
    }
  }
  if (classeUsata >= 50) avvisi.push("Con classe di carico 50-65 kg/m² usare sospensioni da 40 kg (Nonius o distanziatore universale).");
  else avvisi.push("Sospensioni: gancio con molla + pendino portano 25 kg, Nonius/distanziatore universale 40 kg (scegli in base al carico per punto).");

  const cM = cMm / 1000;
  const aM = aMm / 1000;
  const bM = bMm !== null ? bMm / 1000 : null;
  const barra = p.lunghezzaBarraProfiloM;

  // Profili secondari (e primari in doppia orditura)
  const metriSecondari = (area / cM) * sfr;
  voci.push({
    id: "profili-secondari",
    nome: p.sistema === "singola" ? "Profili C (orditura singola)" : "Profili C secondari",
    quantita: arrotonda(metriSecondari),
    unita: "m",
    dettaglio: `interasse ${cMm} mm; circa ${arrotondaSu(metriSecondari / barra)} barre da ${barra} m (profili C 50x27 / 60x27, sfrido incluso)`,
    stima: true,
  });
  let pendini: number;
  if (p.sistema === "doppia" && bM !== null) {
    const metriPrimari = (area / bM) * sfr;
    voci.push({
      id: "profili-primari",
      nome: "Profili C primari",
      quantita: arrotonda(metriPrimari),
      unita: "m",
      dettaglio: `interasse ${bMm} mm; circa ${arrotondaSu(metriPrimari / barra)} barre da ${barra} m`,
      stima: true,
    });
    pendini = arrotondaSu(area / (aM * bM));
    const incroci = arrotondaSu(area / (bM * cM));
    voci.push({
      id: "cavallotti",
      nome: "Ganci/cavallotti di unione primari-secondari",
      quantita: incroci,
      unita: "pezzi",
      dettaglio: "uno per ogni incrocio tra profilo primario e secondario",
      stima: true,
    });
  } else {
    pendini = arrotondaSu(area / (aM * cM));
  }
  voci.push({
    id: "pendini",
    nome: "Sospensioni (pendini + ganci)",
    quantita: pendini,
    unita: "pezzi",
    dettaglio: `distanza ${aMm} mm lungo i profili; lunghezza del pendino secondo il ribassamento voluto`,
  });
  voci.push({
    id: "tasselli-solaio",
    nome: "Tasselli per fissare le sospensioni al solaio",
    quantita: pendini,
    unita: "pezzi",
    dettaglio: "uno per sospensione; tipo da scegliere in base al solaio e al carico",
    stima: true,
  });

  // Guida perimetrale
  voci.push({
    id: "guida-perimetrale",
    nome: "Guida a U perimetrale",
    quantita: arrotonda(perimetro),
    unita: "m",
    dettaglio: `${arrotondaSu(perimetro / barra)} barre da ${barra} m; fissata ogni max 1 m (600 mm se portante)`,
  });
  voci.push({
    id: "tasselli-perimetro",
    nome: "Tasselli per la guida perimetrale",
    quantita: arrotondaSu(perimetro / 1),
    unita: "pezzi",
    dettaglio: "uno ogni 1 m (raccordo non portante)",
    stima: true,
  });
  voci.push({
    id: "guarnizione",
    nome: "Nastro vinilico/guarnizione perimetrale",
    quantita: arrotonda(perimetro),
    unita: "m",
    confezione: { descrizione: `rotolo da ${p.confezioneGuarnizioneM} m`, numero: arrotondaSu(perimetro / p.confezioneGuarnizioneM) },
  });

  // Lastre
  const daCoprire = area * p.stratiLastre;
  const lastre = arrotondaSu((daCoprire * sfr) / p.superficieLastraMq);
  voci.push({
    id: "lastre",
    nome: "Lastre di cartongesso",
    quantita: lastre,
    unita: "lastre",
    dettaglio: `${arrotonda(daCoprire)} m² da coprire (${p.stratiLastre} ${p.stratiLastre === 1 ? "strato" : "strati"}), lastra da ${p.superficieLastraMq} m², sfrido ${p.sfridoPercentuale}%`,
  });
  if (p.spessoreLastraMm < 12.5) avvisi.push("Nei controsoffitti non è consigliato usare lastre sotto i 12,5 mm.");

  // Viti: una ogni 170 mm sui profili secondari, per ogni strato
  const vitiPerStrato = area / (cM * 0.17);
  const perLunghezza = new Map<number, number>();
  for (let s = 1; s <= p.stratiLastre; s++) {
    const l = lunghezzaViteMm(s * p.spessoreLastraMm);
    perLunghezza.set(l, (perLunghezza.get(l) ?? 0) + vitiPerStrato * sfr);
  }
  for (const [l, n] of [...perLunghezza.entries()].sort((a, b) => a[0] - b[0])) {
    const tot = arrotondaSu(n);
    voci.push({
      id: `viti-${l}`,
      nome: `Viti autoperforanti ${l} mm`,
      quantita: tot,
      unita: "pezzi",
      dettaglio: "una ogni 170 mm sui profili secondari",
      confezione: { descrizione: `${p.confezioneVitiPezzi} pz`, numero: arrotondaSu(tot / p.confezioneVitiPezzi) },
      stima: true,
    });
  }

  // Finitura (si stucca la faccia a vista; i manuali contano i consumi per ogni strato: prudente)
  voci.push(
    ...calcolaFinitura(area * p.stratiLastre, {
      livello: p.livelloFinitura,
      rasaturaKgMq: p.rasaturaKgMq,
      confezioneStuccoKg: p.confezioneStuccoKg,
      confezioneNastroM: p.confezioneNastroM,
      sfridoPercentuale: p.sfridoPercentuale,
    }),
  );
  if (p.stratiLastre > 1) {
    avvisi.push("Stucco e nastro sono contati per ogni strato (come nei manuali): con più strati si può riempire solo la fuga del primo strato.");
  }
  if (p.livelloFinitura === "Q3" || p.livelloFinitura === "Q4") {
    avvisi.push(`Finitura ${p.livelloFinitura}: il consumo di rasatura è una stima modificabile.`);
  }
  avvisi.push("Il peso del controsoffitto è stimato (0,68 kg/m² per mm di lastra + 2,5 kg/m² di struttura): controlla la classe di carico, specialmente con impianti o isolante.");
  avvisi.push("Distanza dell'orditura dalle pareti circa 10 cm; giunti di dilatazione e requisiti di fuoco/acustica: verifica le schede del produttore.");

  return {
    superficieMq: arrotonda(area),
    pesoStimatoKgMq: arrotonda(peso),
    classeCarico: classe,
    interassi: {
      secondariMm: cMm,
      primariMm: bMm,
      pendiniMm: aMm,
      automaticoPrimari,
      automaticoPendini,
    },
    voci,
    avvisi,
  };
}
