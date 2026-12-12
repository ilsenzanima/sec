/**
 * Calcolo materiali per una parete o una controparete in cartongesso.
 *
 * Solo funzioni pure (niente React, niente database): la stessa logica si usa nella pagina
 * e, in futuro, anche da una API richiamata dal magazzino.
 * Misure in METRI (o m²) salvo dove il nome del campo dice altro (Cm, Mm).
 */

import {
  HMAX_1_LASTRA,
  HMAX_2_LASTRE,
  HMAX_CONSIGLIATA_1_LASTRA,
  MONTANTI_M_MQ,
  PASSI_TABELLA,
  PROFILI,
  SEZIONI,
  VITI_MQ_FACCIA,
  type Sezione,
} from "./dati";
import {
  arrotonda,
  arrotondaSu,
  calcolaFinitura,
  controllaPositivi,
  interpola,
  lunghezzaViteMm,
  type LivelloFinitura,
  type Voce,
} from "./comuni";

export type Apertura = {
  tipo: "porta" | "finestra";
  larghezzaM: number;
  altezzaM: number;
  /** Altezza del davanzale da terra (solo finestre) */
  quotaDavanzaleM: number;
  quantita: number;
};

export type ParametriParete = {
  /** parete = 2 lati rivestiti; controparete = 1 lato, addossata a un muro */
  tipo: "parete" | "controparete";
  /** Altezza (m). Se `altezzaFine` è indicata, è l'altezza all'inizio della parete */
  altezza: number;
  /** Altezza (m) alla fine della parete, se diversa dall'inizio (parete a trapezio). Assente = uguale */
  altezzaFine?: number;
  larghezza: number;

  /** null = automatico (scelto dal calcolo in base all'altezza) */
  sezione: Sezione | null;
  dorsoDorso: boolean | null;
  passoMontantiCm: number | null;
  /** Rivestimento ceramico incollato: il passo non può superare 40 cm */
  piastrelle: boolean;

  stratiPerLato: number;
  spessoreLastraMm: number;
  superficieLastraMq: number;
  /** Sfrido in % su lastre e lana */
  sfridoPercentuale: number;

  livelloFinitura: LivelloFinitura;
  /** Consumo di rasatura kg/m² per faccia (Q3/Q4); null = valore stimato di default */
  rasaturaKgMq: number | null;

  lana: boolean;

  lunghezzaBarraGuidaM: number;
  interasseFissaggiGuideCm: number;
  riduzioneMontanteMm: number;

  confezioneVitiPezzi: number;
  confezioneStuccoKg: number;
  confezioneNastroM: number;
  confezioneGuarnizioneM: number;

  aperture: Apertura[];
  /** Se true la superficie delle aperture si toglie da lastre, stucco e lana */
  detraiAperture: boolean;
};

export const PARAMETRI_DEFAULT: ParametriParete = {
  tipo: "parete",
  altezza: 2.7,
  larghezza: 4,
  sezione: null,
  dorsoDorso: null,
  passoMontantiCm: null,
  piastrelle: false,
  stratiPerLato: 1,
  spessoreLastraMm: 12.5,
  superficieLastraMq: 3,
  sfridoPercentuale: 5,
  livelloFinitura: "Q2",
  rasaturaKgMq: null,
  lana: true,
  lunghezzaBarraGuidaM: 3,
  interasseFissaggiGuideCm: 50,
  riduzioneMontanteMm: 15,
  confezioneVitiPezzi: 1000,
  confezioneStuccoKg: 10,
  confezioneNastroM: 75,
  confezioneGuarnizioneM: 30,
  aperture: [],
  detraiAperture: true,
};

/** Altezze della parete: la più alta, la più bassa, la media e se è inclinata (trapezio) */
export function altezzeParete(p: Pick<ParametriParete, "altezza" | "altezzaFine">) {
  const fine = p.altezzaFine ?? p.altezza;
  return {
    inizio: p.altezza,
    fine,
    max: Math.max(p.altezza, fine),
    min: Math.min(p.altezza, fine),
    media: (p.altezza + fine) / 2,
    inclinata: Math.abs(p.altezza - fine) > 1e-9,
  };
}

/* ------------------------------------------------------------------ */
/* Scelta automatica di profilo e interasse                            */
/* ------------------------------------------------------------------ */

const indicePasso = (passoCm: number) => {
  // Interasse non in tabella: si usa il valore del passo tabellato più largo che sia >= al
  // passo scelto (più prudente). Oltre 60 cm non ci sono dati.
  const i = [...PASSI_TABELLA].reverse().findIndex((p) => p >= passoCm - 1e-9);
  if (i < 0) return null;
  return PASSI_TABELLA.length - 1 - i;
};

/** Altezza massima (m) per sezione/tipo montanti/interasse; null se non ci sono dati. */
export function altezzaMassima(
  sezione: Sezione,
  dorsoDorso: boolean,
  passoCm: number,
  stratiPerLato: number,
): number | null {
  const idx = indicePasso(passoCm);
  if (idx === null) return null;
  const tabella = stratiPerLato >= 2 ? HMAX_2_LASTRE : HMAX_1_LASTRA;
  const riga = tabella[sezione];
  return (dorsoDorso ? riga.dorso : riga.singoli)[idx];
}

export type Suggerimento = {
  sezione: Sezione;
  dorsoDorso: boolean;
  passoCm: number;
  /** Altezza massima della combinazione (m), già limitata a 5 m se c'è una sola lastra */
  hmaxM: number | null;
  /** false se nessuna combinazione arriva all'altezza richiesta */
  copreAltezza: boolean;
};

/**
 * Propone sezione montante, tipo e interasse in base all'altezza:
 * tra le combinazioni la cui altezza massima copre la parete sceglie quella che usa meno acciaio [STIMA sul costo].
 */
export function suggerisciStruttura(
  altezza: number,
  stratiPerLato: number,
  piastrelle: boolean,
): Suggerimento {
  const cerca = (limita5m: boolean): Suggerimento | null => {
    let migliore: { s: Suggerimento; costo: number } | null = null;
    for (const sezione of SEZIONI) {
      for (const dorsoDorso of [false, true]) {
        for (const passoCm of PASSI_TABELLA) {
          if (piastrelle && passoCm > 40) continue;
          let hmax = altezzaMassima(sezione, dorsoDorso, passoCm, stratiPerLato) as number;
          if (limita5m) hmax = Math.min(hmax, HMAX_CONSIGLIATA_1_LASTRA);
          if (hmax < altezza - 1e-9) continue;
          const costo =
            interpola(passoCm, MONTANTI_M_MQ) * (dorsoDorso ? 2 : 1) * PROFILI[sezione].pesoCosto;
          if (!migliore || costo < migliore.costo - 1e-9) {
            migliore = { s: { sezione, dorsoDorso, passoCm, hmaxM: hmax, copreAltezza: true }, costo };
          }
        }
      }
    }
    return migliore ? migliore.s : null;
  };
  // Con una sola lastra prima si cerca entro i 5 m consigliati; se non basta si guarda oltre
  // (resta l'avviso "meglio 2 lastre").
  const trovato = cerca(stratiPerLato < 2) ?? cerca(false);
  if (trovato) return trovato;
  const tutte = altezzaMassima("C150", true, 30, stratiPerLato) as number;
  return { sezione: "C150", dorsoDorso: true, passoCm: 30, hmaxM: tutte, copreAltezza: false };
}

/* ------------------------------------------------------------------ */
/* Validazione                                                         */
/* ------------------------------------------------------------------ */

export function validaParametri(p: ParametriParete): string[] {
  const errori = controllaPositivi([
    { valore: p.altezza, nome: "L'altezza" },
    ...(p.altezzaFine !== undefined ? [{ valore: p.altezzaFine, nome: "L'altezza finale" }] : []),
    { valore: p.larghezza, nome: "La larghezza" },
    { valore: p.superficieLastraMq, nome: "La superficie della lastra" },
    { valore: p.spessoreLastraMm, nome: "Lo spessore della lastra" },
    { valore: p.lunghezzaBarraGuidaM, nome: "La lunghezza della barra di guida" },
    { valore: p.interasseFissaggiGuideCm, nome: "L'interasse dei fissaggi delle guide" },
    { valore: p.confezioneVitiPezzi, nome: "La confezione delle viti" },
    { valore: p.confezioneStuccoKg, nome: "La confezione dello stucco" },
    { valore: p.confezioneNastroM, nome: "Il rotolo di nastro" },
    { valore: p.confezioneGuarnizioneM, nome: "Il rotolo di guarnizione" },
  ]);
  if (p.passoMontantiCm !== null && (!Number.isFinite(p.passoMontantiCm) || p.passoMontantiCm <= 0)) {
    errori.push("Il passo dei montanti deve essere un numero maggiore di zero (o lascialo vuoto per il valore automatico).");
  }
  if (!Number.isInteger(p.stratiPerLato) || p.stratiPerLato < 1) {
    errori.push("Gli strati di lastre per lato devono essere almeno 1.");
  }
  if (!Number.isFinite(p.sfridoPercentuale) || p.sfridoPercentuale < 0) {
    errori.push("Lo sfrido non può essere negativo.");
  }
  if (!Number.isFinite(p.riduzioneMontanteMm) || p.riduzioneMontanteMm < 0 || p.riduzioneMontanteMm / 1000 >= altezzeParete(p).min) {
    errori.push("La riduzione del montante deve essere positiva e minore dell'altezza.");
  }
  if (p.rasaturaKgMq !== null && (!Number.isFinite(p.rasaturaKgMq) || p.rasaturaKgMq < 0)) {
    errori.push("Il consumo di rasatura non può essere negativo.");
  }
  const hMaxVal = altezzeParete(p).max;
  p.aperture.forEach((a, i) => {
    const n = `Apertura ${i + 1}`;
    if (!(a.larghezzaM > 0) || !(a.altezzaM > 0) || !Number.isFinite(a.larghezzaM + a.altezzaM)) {
      errori.push(`${n}: larghezza e altezza devono essere maggiori di zero.`);
    } else if (!Number.isInteger(a.quantita) || a.quantita < 1) {
      errori.push(`${n}: la quantità deve essere almeno 1.`);
    } else if (a.larghezzaM >= p.larghezza) {
      errori.push(`${n}: è più larga della parete.`);
    } else if (a.tipo === "porta" && a.altezzaM >= hMaxVal) {
      errori.push(`${n}: la porta è più alta della parete.`);
    } else if (a.tipo === "finestra" && !(a.quotaDavanzaleM >= 0 && a.quotaDavanzaleM + a.altezzaM < hMaxVal)) {
      errori.push(`${n}: il davanzale più l'altezza della finestra devono stare dentro l'altezza della parete.`);
    }
  });
  return errori;
}

/* ------------------------------------------------------------------ */
/* Calcolo                                                             */
/* ------------------------------------------------------------------ */

export type RisultatoParete = {
  superficieLordaMq: number;
  superficieNettaMq: number;
  struttura: {
    sezione: Sezione;
    dorsoDorso: boolean;
    passoCm: number;
    /** true se il valore è stato scelto dal calcolo e non dall'utente */
    sezioneAutomatica: boolean;
    passoAutomatico: boolean;
    dorsoAutomatico: boolean;
    hmaxM: number | null;
    spessoreFinitoMm: number;
    /** Spessore acciaio dei montanti (mm) */
    spessoreMontanteMm: number;
  };
  suggerimento: Suggerimento;
  voci: Voce[];
  avvisi: string[];
};

export function calcolaParete(p: ParametriParete): RisultatoParete {
  const errori = validaParametri(p);
  if (errori.length > 0) throw new Error(errori.join(" "));

  const avvisi: string[] = [];
  const voci: Voce[] = [];
  const lati = p.tipo === "parete" ? 2 : 1;
  const controparete = p.tipo === "controparete";
  // Altezze: con `altezzaFine` la parete è un trapezio; struttura e profilo si scelgono sull'altezza massima
  const H = altezzeParete(p);

  /* --- struttura: scelta automatica o manuale --- */
  const sugg = suggerisciStruttura(H.max, p.stratiPerLato, p.piastrelle);
  const sezione = p.sezione ?? (controparete ? "C50" : sugg.sezione);
  const sezioneAutomatica = p.sezione === null;
  const dorsoAutomatico = p.dorsoDorso === null;
  const dorso = controparete ? false : (p.dorsoDorso ?? sugg.dorsoDorso);
  const passoAutomatico = p.passoMontantiCm === null;
  const passo = p.passoMontantiCm ?? (controparete ? (p.piastrelle ? 40 : 60) : sugg.passoCm);
  const profilo = PROFILI[sezione];

  let hmax: number | null = null;
  if (!controparete) {
    hmax = altezzaMassima(sezione, dorso, passo, p.stratiPerLato);
    if (hmax === null) {
      avvisi.push(`Per un passo di ${passo} cm non ci sono tabelle di altezza massima (arrivano fino a 60 cm): verifica la scheda tecnica.`);
    } else if (H.max > hmax + 1e-9) {
      avvisi.push(
        `Altezza ${arrotonda(H.max)} m oltre il massimo di ${hmax} m per ${sezione}${dorso ? " dorso-dorso" : ""} a passo ${passo} cm: ` +
          (sugg.copreAltezza
            ? `scegli ad esempio ${sugg.sezione}${sugg.dorsoDorso ? " dorso-dorso" : ""} a passo ${sugg.passoCm} cm.`
            : "serve una verifica strutturale (profilo più grande, doppia orditura o più lastre)."),
      );
    } else if (p.stratiPerLato < 2 && H.max > HMAX_CONSIGLIATA_1_LASTRA) {
      avvisi.push("Con una sola lastra per lato si consiglia di non superare 5 m di altezza (micro-fessure sui giunti): meglio 2 lastre.");
    }
    if (!sugg.copreAltezza && p.sezione === null && p.passoMontantiCm === null && p.dorsoDorso === null) {
      avvisi.push("Nessuna combinazione delle tabelle copre questa altezza: ho preso la più alta. Serve una verifica del progettista.");
    }
  } else {
    avvisi.push("Controparete: le altezze massime dipendono dal fissaggio al supporto. Verifica la scheda tecnica del produttore.");
  }
  if (p.piastrelle && passo > 40) {
    avvisi.push("Con rivestimenti ceramici incollati il passo dei montanti non deve superare 40 cm.");
  }
  if (p.stratiPerLato >= 3) {
    avvisi.push("Con 3 o più strati le quantità di viti sono stimate dai dati dei 2 strati.");
  }
  if (H.inclinata) {
    avvisi.push(`Parete a quote diverse (da ${arrotonda(H.inizio)} a ${arrotonda(H.fine)} m): superfici sull'area reale del trapezio, montanti lunghi quanto l'altezza nel loro punto, profilo scelto sull'altezza massima.`);
  }
  if (H.max > 4) {
    avvisi.push("Sopra i 4 m i montanti sono disponibili solo da 0,8 mm (profili C 75/100/150, barre da 5 a 8 m) e vanno fissati con viti autoperforanti.");
  }
  if (p.larghezza > 15) {
    avvisi.push(`Servono giunti di dilatazione ogni 15 m di parete: ${arrotondaSu(p.larghezza / 15) - 1} giunto/i.`);
  }

  /* --- superfici --- */
  const lorda = H.media * p.larghezza;
  const areaAperture = p.aperture.reduce((s, a) => s + a.larghezzaM * a.altezzaM * a.quantita, 0);
  const netta = Math.max(0, lorda - (p.detraiAperture ? areaAperture : 0));

  /* --- montanti: lunghezza, quantità, barre --- */
  const rid = p.riduzioneMontanteMm / 1000;
  const lMont = H.max - rid; // il più lungo (decide la barra)
  const lMedia = H.media - rid;
  const passoM = passo / 100;
  const nPosizioni = arrotondaSu(p.larghezza / passoM) + 1;
  const copie = dorso ? 2 : 1;
  let montantiInteri = nPosizioni * copie;
  // Lunghezza di ogni montante lungo la parete (uno ogni passo, l'ultimo a fine parete)
  const lunghezzeBase: number[] = [];
  for (let i = 0; i < nPosizioni; i++) {
    const x = Math.min(i * passoM, p.larghezza);
    lunghezzeBase.push(H.inizio + ((H.fine - H.inizio) * x) / p.larghezza - rid);
  }
  const cortiM: number[] = []; // lunghezze dei pezzi corti sopra/sotto le aperture
  // Guida in alto: segue la pendenza
  const guidaAlto = Math.hypot(p.larghezza, H.fine - H.inizio);
  let guideTot = p.larghezza + guidaAlto;
  let traversiGuideM = 0;
  for (const a of p.aperture) {
    const q = a.quantita;
    const nTolti = Math.floor(a.larghezzaM / passoM);
    montantiInteri += (-nTolti + 4) * q; // via i montanti nel vano, dentro 2 stipiti doppi (4 pezzi)
    const nSopra = arrotondaSu(a.larghezzaM / passoM);
    const quota = a.tipo === "finestra" ? a.quotaDavanzaleM : 0;
    const sopra = H.media - (quota + a.altezzaM) - rid;
    for (let i = 0; i < nSopra * q; i++) if (sopra > 0.05) cortiM.push(sopra);
    traversiGuideM += (a.larghezzaM + 0.1) * q; // traverso sopra
    if (a.tipo === "finestra") {
      traversiGuideM += (a.larghezzaM + 0.1) * q; // traverso sotto
      const sotto = quota - p.riduzioneMontanteMm / 1000;
      for (let i = 0; i < nSopra * q; i++) if (sotto > 0.05) cortiM.push(sotto);
    } else {
      guideTot -= (a.larghezzaM - 0.4) * q; // guida a pavimento interrotta, +20 cm per lato
    }
  }
  montantiInteri = Math.max(montantiInteri, 2);

  // Lunghezza commerciale: la più corta che contiene il montante
  const opzioni = [
    ...profilo.montante06M.map((l) => ({ l, sp: 0.6 })),
    ...profilo.montante08M.map((l) => ({ l, sp: 0.8 })),
  ].sort((a, b) => a.l - b.l || a.sp - b.sp);
  const scelta = opzioni.find((o) => o.l >= lMont - 1e-9) ?? null;
  const barraMont = scelta?.l ?? Math.max(...opzioni.map((o) => o.l));
  const spMont = scelta?.sp ?? 0.8;
  if (!scelta) {
    avvisi.push(`Il montante (${arrotonda(lMont)} m) è più lungo delle barre di ${sezione}: vanno giuntati con sovrapposizione e viti ogni 50-100 cm.`);
  }
  const perBarra = Math.max(1, Math.floor(barraMont / lMont + 1e-9));
  // Lunghezza totale dei montanti interi: quelli sulla linea + gli aggiunti/tolti dalle aperture (a lunghezza media)
  const lunghezzaTotale =
    lunghezzeBase.reduce((s, x) => s + x, 0) * copie + (montantiInteri - nPosizioni * copie) * lMedia;
  const barreInteri = H.inclinata
    ? arrotondaSu(lunghezzaTotale / barraMont) // stima: i pezzi si ricavano tagliando le barre
    : scelta
      ? arrotondaSu(montantiInteri / perBarra)
      : montantiInteri * arrotondaSu(lMont / barraMont);
  voci.push({
    id: "montanti",
    nome: `Montanti ${sezione}/50${dorso ? " (dorso-dorso)" : ""}`,
    quantita: montantiInteri,
    unita: "pezzi",
    stima: H.inclinata || undefined,
    dettaglio:
      (H.inclinata
        ? `da ${arrotonda(Math.min(...lunghezzeBase))} a ${arrotonda(Math.max(...lunghezzeBase))} m`
        : `ciascuno da ${arrotonda(lMont)} m`) +
      `; passo ${passo} cm; barre da ${barraMont} m (acciaio ${spMont} mm): ${barreInteri} barre` +
      (p.aperture.length ? "; compresi gli stipiti doppi delle aperture" : ""),
  });
  if (cortiM.length > 0) {
    const tot = cortiM.reduce((s, x) => s + x, 0);
    voci.push({
      id: "montanti-corti",
      nome: "Montanti corti sopra/sotto le aperture",
      quantita: cortiM.length,
      unita: "pezzi",
      dettaglio: `${arrotonda(tot)} m in totale, circa ${arrotondaSu(tot / barraMont)} barre da ${barraMont} m`,
      stima: true,
    });
  }

  /* --- guide, guarnizione, fissaggi --- */
  guideTot = Math.max(guideTot, 0) + traversiGuideM;
  voci.push({
    id: "guide",
    nome: `Guide U ${sezione === "C50" ? "50" : sezione.slice(1)}/40`,
    quantita: arrotonda(guideTot),
    unita: "m",
    dettaglio:
      `${arrotondaSu(guideTot / p.lunghezzaBarraGuidaM)} barre da ${p.lunghezzaBarraGuidaM} m` +
      (p.aperture.length ? "; contate anche le guide sopra/sotto le aperture e la guida a pavimento interrotta alle porte (+20 cm per lato)" : ""),
  });
  const guarnizioneM = p.larghezza + guidaAlto;
  voci.push({
    id: "guarnizione",
    nome: "Nastro di guarnizione sulle guide",
    quantita: arrotonda(guarnizioneM),
    unita: "m",
    dettaglio: "polietilene espanso mono/biadesivo sull'anima delle guide",
    confezione: {
      descrizione: `rotolo da ${p.confezioneGuarnizioneM} m`,
      numero: arrotondaSu(guarnizioneM / p.confezioneGuarnizioneM),
    },
  });
  const perGuida = arrotondaSu(p.larghezza / (p.interasseFissaggiGuideCm / 100)) + 1;
  voci.push({
    id: "fissaggi-guide",
    nome: "Fissaggi delle guide (tasselli)",
    quantita: perGuida * 2,
    unita: "pezzi",
    dettaglio: `uno ogni ${p.interasseFissaggiGuideCm} cm su guida a pavimento e a soffitto`,
    stima: true,
  });

  /* --- lastre --- */
  const strati = p.stratiPerLato;
  const daCoprire = netta * lati * strati;
  const lastre = arrotondaSu((daCoprire * (1 + p.sfridoPercentuale / 100)) / p.superficieLastraMq);
  voci.push({
    id: "lastre",
    nome: "Lastre di cartongesso",
    quantita: lastre,
    unita: "lastre",
    dettaglio: `${arrotonda(daCoprire)} m² da coprire (${lati} ${lati === 1 ? "lato" : "lati"} x ${strati} ${strati === 1 ? "strato" : "strati"}), lastra da ${p.superficieLastraMq} m², sfrido ${p.sfridoPercentuale}%`,
  });

  /* --- viti --- */
  const colonna = dorso ? "dorso" : "singoli";
  const rate = (t: { singoli: readonly number[]; dorso: readonly number[] }): number => {
    const r = t[colonna];
    // interpolazione sull'interasse (30, 40, 60) a partire dalla tabella 60/40/30
    return interpola(passo, [
      [30, r[2]],
      [40, r[1]],
      [60, r[0]],
    ]);
  };
  const vitiPerLunghezza = new Map<number, number>();
  for (let s = 1; s <= strati; s++) {
    const t = strati === 1 ? VITI_MQ_FACCIA.unStrato : s === 1 ? VITI_MQ_FACCIA.primoStrato : VITI_MQ_FACCIA.stratiSuccessivi;
    const n = rate(t) * netta * lati;
    const lung = lunghezzaViteMm(s * p.spessoreLastraMm);
    vitiPerLunghezza.set(lung, (vitiPerLunghezza.get(lung) ?? 0) + n);
  }
  const tipoVite = spMont > 0.6 ? "autoperforante (profili oltre 0,6 mm)" : "punta chiodo";
  for (const [lung, n] of [...vitiPerLunghezza.entries()].sort((a, b) => a[0] - b[0])) {
    const tot = arrotondaSu(n * (1 + p.sfridoPercentuale / 100));
    voci.push({
      id: `viti-${lung}`,
      nome: `Viti autoperforanti ${lung} mm (${tipoVite})`,
      quantita: tot,
      unita: "pezzi",
      dettaglio: "da tabella consumi medi (interassi tipici), più sfrido",
      confezione: { descrizione: `${p.confezioneVitiPezzi} pz`, numero: arrotondaSu(tot / p.confezioneVitiPezzi) },
      stima: true,
    });
  }

  /* --- lana --- */
  if (p.lana) {
    const lana = netta * (1 + p.sfridoPercentuale / 100);
    voci.push({
      id: "lana",
      nome: `Lana minerale in intercapedine, spessore ${profilo.lanaMm} mm`,
      quantita: arrotonda(lana),
      unita: "m²",
      dettaglio: `spessore in base al profilo ${sezione}; densità e tipo (vetro/roccia) secondo acustica e fuoco`,
    });
  }

  /* --- finitura: stucco, nastro, rasatura --- */
  voci.push(
    ...calcolaFinitura(netta * lati, {
      livello: p.livelloFinitura,
      rasaturaKgMq: p.rasaturaKgMq,
      confezioneStuccoKg: p.confezioneStuccoKg,
      confezioneNastroM: p.confezioneNastroM,
      sfridoPercentuale: p.sfridoPercentuale,
    }),
  );
  if (p.livelloFinitura === "Q3" || p.livelloFinitura === "Q4") {
    avvisi.push(`Finitura ${p.livelloFinitura}: il consumo di rasatura non è nei manuali, è una stima modificabile (${p.rasaturaKgMq ?? (p.livelloFinitura === "Q3" ? 0.5 : 1.5)} kg/m² per faccia).`);
  }
  if (p.aperture.length > 0) {
    avvisi.push("Aperture: profili di rinforzo (stipiti doppi, traversi) e montanti corti sono una stima basata sugli schemi tipici di posa; verifica con il progetto. Per porte tagliafuoco o pesanti servono profili speciali (es. asolato da 2 mm).");
  }
  if (H.max < 2.7) {
    avvisi.push("Per pareti sotto i 2,7 m il nastro biadesivo può sostituire i tasselli sulle guide (se non ci sono requisiti REI).");
  }

  const spessoreFinito = profilo.animaMm + lati * strati * p.spessoreLastraMm;

  return {
    superficieLordaMq: arrotonda(lorda),
    superficieNettaMq: arrotonda(netta),
    struttura: {
      sezione,
      dorsoDorso: dorso,
      passoCm: passo,
      sezioneAutomatica,
      passoAutomatico,
      dorsoAutomatico,
      hmaxM: hmax,
      spessoreFinitoMm: spessoreFinito,
      spessoreMontanteMm: spMont,
    },
    suggerimento: sugg,
    voci,
    avvisi,
  };
}
