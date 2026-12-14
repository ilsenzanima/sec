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
  profiloDi,
  type Sezione,
  type TipoMontante,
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
import { LANE_MAGAZZINO, STUCCO_MAGAZZINO, articoloVite, guarnizioneGuida, NASTRO_GIUNTI_MAGAZZINO, barreGuida, barreMontante, codiceBarra, laneCheStanno, LUNGHEZZE_VITI_MAGAZZINO } from "./catalogo";
import { REGOLE_DEFAULT, interasseVitiCm, type Regole } from "./regole";

export type Apertura = {
  tipo: "porta" | "finestra";
  larghezzaM: number;
  altezzaM: number;
  /** Altezza del davanzale da terra (solo finestre) */
  quotaDavanzaleM: number;
  quantita: number;
};

/** Un tratto della superficie: larghezza e altezza (costante o che cambia in modo lineare da inizio a fine tratto) */
export type Tratto = { larghezzaM: number; altezzaM: number; altezzaFineM?: number };

export type ParametriParete = {
  /** parete = 2 lati rivestiti di norma; controparete = 1 lato, addossata a un muro */
  tipo: "parete" | "controparete";
  /** Lati rivestiti con le lastre. Assente = 2 per la parete, 1 per la controparete */
  lati?: 1 | 2;

  /* --- Geometria: il primo tratto è `altezza` x `larghezza`; gli altri, se ci sono, seguono in `tratti` --- */
  /** Altezza (m). Se `altezzaFine` è indicata, è l'altezza all'inizio del primo tratto */
  altezza: number;
  /** Altezza (m) alla fine del primo tratto, se diversa dall'inizio (soffitto spiovente, trapezio). Assente = uguale */
  altezzaFine?: number;
  /** Larghezza (m) del primo tratto */
  larghezza: number;
  /** Altri tratti in sequenza dopo il primo (es. muro a trapezio: stessa altezza fino a una larghezza, poi un'altra) */
  tratti?: Tratto[];

  /* --- Composizione --- */
  /** null = quello proposto dalle Regole (con il tipo di calcolo) */
  sezione: TipoMontante | null;
  dorsoDorso: boolean | null;
  /** null = il passo delle Regole (60 cm di partenza) */
  passoMontantiCm: number | null;

  stratiPerLato: number;
  spessoreLastraMm: number;
  superficieLastraMq: number;
  /** Lastra scelta dal Magazzino (codice e nome), per la distinta */
  lastraCodice?: string;
  lastraNome?: string;
  /** Lana scelta dal Magazzino; null/assente = la più spessa che sta nel profilo */
  lanaCodice?: string | null;
  /** Sfrido in % su lastre e lana */
  sfridoPercentuale: number;

  livelloFinitura: LivelloFinitura;
  /** Consumo di rasatura kg/m² per faccia (Q3/Q4); null = valore stimato di default */
  rasaturaKgMq: number | null;

  lana: boolean;

  /** Regole dell'operatore (consumi, interassi viti, default). Assenti = valori di partenza */
  regole?: Regole;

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

type Geometria = Pick<ParametriParete, "altezza" | "altezzaFine" | "tratti"> & { larghezza?: number };

/** Tutti i tratti della superficie, il primo compreso, con l'altezza finale sempre indicata */
export function trattiParete(p: Geometria): Required<Tratto>[] {
  const primo = { larghezzaM: p.larghezza !== undefined && Number.isFinite(p.larghezza) ? p.larghezza : 1, altezzaM: p.altezza, altezzaFineM: p.altezzaFine ?? p.altezza };
  const altri = (p.tratti ?? []).map((t) => ({ larghezzaM: t.larghezzaM, altezzaM: t.altezzaM, altezzaFineM: t.altezzaFineM ?? t.altezzaM }));
  return [primo, ...altri];
}

/** Altezze della superficie: la più alta, la più bassa, la media (sull'area) e se non è un rettangolo */
export function altezzeParete(p: Geometria) {
  const T = trattiParete(p);
  const larghezza = T.reduce((s, t) => s + t.larghezzaM, 0);
  const area = T.reduce((s, t) => s + (t.larghezzaM * (t.altezzaM + t.altezzaFineM)) / 2, 0);
  const tutte = T.flatMap((t) => [t.altezzaM, t.altezzaFineM]);
  const max = Math.max(...tutte);
  const min = Math.min(...tutte);
  return {
    inizio: T[0].altezzaM,
    fine: T[T.length - 1].altezzaFineM,
    max,
    min,
    media: larghezza > 0 ? area / larghezza : T[0].altezzaM,
    larghezza,
    area,
    inclinata: Math.abs(max - min) > 1e-9,
    tratti: T,
  };
}

/** Altezza della superficie alla distanza `x` (m) dall'inizio */
export function altezzaA(p: Geometria, x: number): number {
  const T = trattiParete(p);
  let x0 = 0;
  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    const ultimo = i === T.length - 1;
    if (x < x0 + t.larghezzaM - 1e-9 || ultimo) {
      const f = t.larghezzaM > 0 ? Math.min(1, Math.max(0, (x - x0) / t.larghezzaM)) : 0;
      return t.altezzaM + (t.altezzaFineM - t.altezzaM) * f;
    }
    x0 += t.larghezzaM;
  }
  return T[0].altezzaM;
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
  piastrelle = false,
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
    ...(p.tratti ?? []).flatMap((t, i) => [
      { valore: t.larghezzaM, nome: `Tratto ${i + 2}: la larghezza` },
      { valore: t.altezzaM, nome: `Tratto ${i + 2}: l'altezza` },
      ...(t.altezzaFineM !== undefined ? [{ valore: t.altezzaFineM, nome: `Tratto ${i + 2}: l'altezza finale` }] : []),
    ]),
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
    errori.push("Il passo dei montanti deve essere un numero maggiore di zero (o lascialo vuoto per il valore delle Regole).");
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
  if (p.lati !== undefined && p.lati !== 1 && p.lati !== 2) errori.push("I lati rivestiti possono essere 1 o 2.");
  const G = altezzeParete(p);
  const hMaxVal = G.max;
  p.aperture.forEach((a, i) => {
    const n = `Apertura ${i + 1}`;
    if (!(a.larghezzaM > 0) || !(a.altezzaM > 0) || !Number.isFinite(a.larghezzaM + a.altezzaM)) {
      errori.push(`${n}: larghezza e altezza devono essere maggiori di zero.`);
    } else if (!Number.isInteger(a.quantita) || a.quantita < 1) {
      errori.push(`${n}: la quantità deve essere almeno 1.`);
    } else if (a.larghezzaM >= G.larghezza) {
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
  /** Larghezza totale (somma dei tratti) in m */
  larghezzaTotaleM: number;
  struttura: {
    sezione: TipoMontante;
    dorsoDorso: boolean;
    passoCm: number;
    /** true se il valore viene dalle Regole e non è stato scelto dall'utente */
    sezioneAutomatica: boolean;
    passoAutomatico: boolean;
    dorsoAutomatico: boolean;
    /** Altezza massima indicativa della tabella (solo pareti con profili C); non è un limite certo */
    hmaxM: number | null;
    spessoreFinitoMm: number;
    /** Spessore acciaio dei montanti (mm) */
    spessoreMontanteMm: number;
    /** Come si compone lo spessore finito (mm) */
    spessori: { guidaMm: number; montanteMm: number; sistemaMm: number; lastreLatoMm: number; lati: number; totaleMm: number };
    /** Il montante sta con la schiena verso la lastra da avvitare (49x27) */
    schienaVersoLastra: boolean;
    nomeGuida: string;
    nomeMontante: string;
  };
  suggerimento: Suggerimento;
  voci: Voce[];
  avvisi: string[];
};

/** Vite del Magazzino per lo spessore da attraversare; se non c'è, la misura commerciale più vicina (da acquistare) */
function viteMagazzino(spessoreDaAttraversareMm: number) {
  const minimo = spessoreDaAttraversareMm + 10;
  const lung = LUNGHEZZE_VITI_MAGAZZINO.find((l) => l >= minimo - 1e-9);
  if (lung !== undefined) return { lung, aMagazzino: true as const };
  return { lung: lunghezzaViteMm(spessoreDaAttraversareMm), aMagazzino: false as const };
}

const fmtM = (n: number) => String(arrotonda(n)).replace(".", ",");

export function calcolaParete(p: ParametriParete): RisultatoParete {
  const errori = validaParametri(p);
  if (errori.length > 0) throw new Error(errori.join(" "));

  const rg = p.regole ?? REGOLE_DEFAULT;
  const avvisi: string[] = [];
  const voci: Voce[] = [];
  const controparete = p.tipo === "controparete";
  const lati = p.lati ?? (controparete ? 1 : 2);
  // Geometria: uno o più tratti; la larghezza vera è la somma
  const H = altezzeParete(p);
  const L = H.larghezza;

  /* --- struttura: dalle Regole, salvo scelta manuale --- */
  const sugg = suggerisciStruttura(H.max, p.stratiPerLato);
  const sezione: TipoMontante = p.sezione ?? (controparete ? rg.profiloControparete : rg.profiloParete);
  const sezioneAutomatica = p.sezione === null;
  const dorsoAutomatico = p.dorsoDorso === null;
  const piccolo = sezione === "M49x27";
  const dorso = controparete || piccolo ? false : (p.dorsoDorso ?? false);
  const passoAutomatico = p.passoMontantiCm === null;
  const passo = p.passoMontantiCm ?? rg.passoMontantiCm;
  const profilo = profiloDi(sezione);

  /* --- spessori: guida, montante, lastre --- */
  const sistemaMm = Math.max(profilo.animaMm, profilo.profonditaMontanteMm);
  const lastreLatoMm = p.stratiPerLato * p.spessoreLastraMm;
  const spessoreFinito = sistemaMm + lati * lastreLatoMm;

  let hmax: number | null = null;
  if (!controparete && !piccolo) {
    hmax = altezzaMassima(sezione as Sezione, dorso, passo, p.stratiPerLato);
    if (hmax === null) {
      avvisi.push(`Per un passo di ${passo} cm non ci sono tabelle di altezza massima (arrivano fino a 60 cm): verifica la scheda tecnica.`);
    } else if (H.max > hmax + 1e-9) {
      avvisi.push(
        `Altezza ${arrotonda(H.max)} m oltre il massimo di ${hmax} m indicato in tabella per ${sezione}${dorso ? " dorso-dorso" : ""} a passo ${passo} cm. ` +
          `È un valore indicativo (l'altezza massima dipende da molti fattori, non solo dalla scheda): rivedi profilo e passo a mano.`,
      );
    } else if (p.stratiPerLato < 2 && H.max > HMAX_CONSIGLIATA_1_LASTRA) {
      avvisi.push("Con una sola lastra per lato si consiglia di non superare 5 m di altezza (micro-fessure sui giunti): meglio 2 lastre.");
    }
  } else if (piccolo) {
    avvisi.push(
      controparete
        ? "Montante 49x27 con guida 28x30: poco spessore, adatto a contropareti e soffitti. Il montante sta con la schiena rivolta verso la lastra da avvitare; le altezze massime dipendono dal fissaggio al supporto."
        : "Il montante 49x27 è pensato per contropareti e soffitti: per una parete che sta in piedi da sola serve un profilo più grande.",
    );
  } else {
    avvisi.push("Controparete: le altezze massime dipendono dal fissaggio al supporto. Verifica la scheda tecnica del produttore.");
  }
  if (p.stratiPerLato >= 3) {
    avvisi.push("Con 3 o più strati le quantità di viti seguono gli interassi delle Regole (primo, intermedio, ultimo strato).");
  }
  if (H.inclinata) {
    avvisi.push(`Superficie a quote diverse (da ${arrotonda(H.min)} a ${arrotonda(H.max)} m): superfici sull'area reale, montanti lunghi quanto l'altezza nel loro punto, guida in alto lungo la pendenza.`);
  }
  const T = H.tratti;
  if (T.some((t, i) => i > 0 && Math.abs(t.altezzaM - T[i - 1].altezzaFineM) > 1e-9)) {
    avvisi.push("Tra due tratti l'altezza cambia di colpo (gradino): la guida in alto non conta il pezzo verticale e i montanti seguono l'altezza del tratto in cui cadono.");
  }
  if (H.max > 4) {
    avvisi.push("Sopra i 4 m i montanti si trovano solo in barre lunghe e vanno fissati con viti autoperforanti: verifica che il Magazzino le abbia.");
  }
  if (L > 15) {
    avvisi.push(`Servono giunti di dilatazione ogni 15 m di parete: ${arrotondaSu(L / 15) - 1} giunto/i.`);
  }

  /* --- superfici --- */
  const lorda = H.area;
  const areaAperture = p.aperture.reduce((s, a) => s + a.larghezzaM * a.altezzaM * a.quantita, 0);
  const netta = Math.max(0, lorda - (p.detraiAperture ? areaAperture : 0));

  /* --- montanti: lunghezza, quantità, barre --- */
  const rid = p.riduzioneMontanteMm / 1000;
  const lMont = H.max - rid; // il più lungo (decide la barra)
  const lMedia = H.media - rid;
  const passoM = passo / 100;
  const nPosizioni = arrotondaSu(L / passoM) + 1;
  const copie = dorso ? 2 : 1;
  let montantiInteri = nPosizioni * copie;
  // Lunghezza di ogni montante lungo la superficie (uno ogni passo, l'ultimo a fine superficie)
  const lunghezzeBase: number[] = [];
  for (let i = 0; i < nPosizioni; i++) {
    const x = Math.min(i * passoM, L);
    lunghezzeBase.push(altezzaA(p, x) - rid);
  }
  const cortiM: number[] = []; // lunghezze dei pezzi corti sopra/sotto le aperture
  // Guida in alto: segue la pendenza di ogni tratto
  const guidaAlto = T.reduce((s, t) => s + Math.hypot(t.larghezzaM, t.altezzaFineM - t.altezzaM), 0);
  let guideTot = L + guidaAlto;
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

  // Lunghezza commerciale: la più corta barra del Magazzino che contiene il montante
  const opzioni = [
    ...profilo.montante06M.map((l) => ({ l, sp: 0.6 })),
    ...profilo.montante08M.map((l) => ({ l, sp: 0.8 })),
  ].sort((a, b) => a.l - b.l || a.sp - b.sp);
  const scelta = opzioni.find((o) => o.l >= lMont - 1e-9) ?? null;
  const barraMont = scelta?.l ?? Math.max(...opzioni.map((o) => o.l));
  const spMont = scelta?.sp ?? 0.6;
  if (!scelta) {
    avvisi.push(`Il montante (${arrotonda(lMont)} m) è più lungo delle barre a Magazzino per questo profilo (max ${barraMont} m): vanno giuntati con sovrapposizione e viti ogni 50-100 cm.`);
  }
  const barreMont = barreMontante(profilo.chiaveMontante);
  const codiceMont = codiceBarra(barreMont, barraMont);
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
    nome: `${profilo.nomeMontante}${dorso ? " (dorso-dorso)" : ""}`,
    codice: codiceMont,
    quantita: montantiInteri,
    unita: "pezzi",
    stima: H.inclinata || undefined,
    dettaglio:
      (H.inclinata
        ? `da ${arrotonda(Math.min(...lunghezzeBase))} a ${arrotonda(Math.max(...lunghezzeBase))} m`
        : `ciascuno da ${arrotonda(lMont)} m`) +
      `; passo ${passo} cm; barre da ${barraMont} m (acciaio ${spMont} mm): ${barreInteri} barre` +
      (piccolo ? "; schiena rivolta verso la lastra da avvitare" : "") +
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
  const barreG = barreGuida(profilo.animaMm);
  const codiceGuida = codiceBarra(barreG, p.lunghezzaBarraGuidaM);
  voci.push({
    id: "guide",
    nome: profilo.nomeGuida,
    codice: codiceGuida,
    quantita: arrotonda(guideTot),
    unita: "m",
    dettaglio:
      `${arrotondaSu(guideTot / p.lunghezzaBarraGuidaM)} barre da ${p.lunghezzaBarraGuidaM} m` +
      (codiceGuida || barreG.length === 0 ? "" : ` (a Magazzino: barre da ${barreG.map((b) => b.lunghezzaM).join(" e ")} m)`) +
      (p.aperture.length ? "; contate anche le guide sopra/sotto le aperture e la guida a pavimento interrotta alle porte (+20 cm per lato)" : ""),
  });
  const guarnizioneM = L + guidaAlto;
  voci.push({
    id: "guarnizione",
    nome: "Nastro di guarnizione sulle guide",
    codice: guarnizioneGuida(profilo.animaMm).codice,
    quantita: arrotonda(guarnizioneM),
    unita: "m",
    dettaglio: `sull'anima delle guide; articolo del Magazzino da confermare: ${guarnizioneGuida(profilo.animaMm).nome}`,
    confezione: {
      descrizione: `rotolo da ${p.confezioneGuarnizioneM} m`,
      numero: arrotondaSu(guarnizioneM / p.confezioneGuarnizioneM),
    },
  });
  const perGuida = arrotondaSu(L / (p.interasseFissaggiGuideCm / 100)) + 1;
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
    nome: p.lastraNome ? `Lastre: ${p.lastraNome}` : "Lastre di cartongesso",
    codice: p.lastraCodice,
    quantita: lastre,
    unita: "lastre",
    dettaglio: `${arrotonda(daCoprire)} m² da coprire (${lati} ${lati === 1 ? "lato" : "lati"} x ${strati} ${strati === 1 ? "strato" : "strati"}), lastra da ${arrotonda(p.superficieLastraMq)} m² e ${p.spessoreLastraMm} mm, sfrido ${p.sfridoPercentuale}%`,
  });

  /* --- viti: una ogni "interasse" lungo montanti e guide (Regole) --- */
  // metri di profilo su cui si avvita per m² di superficie: montanti ogni passo + guide in alto e in basso
  const metriProfiloMq = 1 / passoM + 2 / H.media;
  const vitiPerLunghezza = new Map<number, { n: number; aMagazzino: boolean }>();
  for (let s = 1; s <= strati; s++) {
    const interasse = interasseVitiCm(rg, s, strati);
    const n = metriProfiloMq * (100 / interasse) * netta * lati;
    const v = viteMagazzino(s * p.spessoreLastraMm);
    const prima = vitiPerLunghezza.get(v.lung);
    vitiPerLunghezza.set(v.lung, { n: (prima?.n ?? 0) + n, aMagazzino: v.aMagazzino });
  }
  for (const [lung, { n, aMagazzino }] of [...vitiPerLunghezza.entries()].sort((a, b) => a[0] - b[0])) {
    const tot = arrotondaSu(n * (1 + p.sfridoPercentuale / 100));
    const art = articoloVite(lung);
    voci.push({
      id: `viti-${lung}`,
      nome: art ? art.nome : `Viti per cartongesso 3,5x${lung} mm`,
      codice: art?.codice,
      quantita: tot,
      unita: "pezzi",
      dettaglio:
        "interassi delle Regole (strato singolo " + rg.viteInterasseStratoSingoloCm + " cm), più sfrido" +
        (aMagazzino ? "" : "; questa lunghezza non è a Magazzino"),
      confezione: { descrizione: `${p.confezioneVitiPezzi} pz`, numero: arrotondaSu(tot / p.confezioneVitiPezzi) },
      stima: true,
    });
  }

  /* --- lana: dal Magazzino, nello spessore che sta nel profilo --- */
  if (p.lana) {
    const lana = netta * (1 + p.sfridoPercentuale / 100);
    const scelta = p.lanaCodice ? LANE_MAGAZZINO.find((l) => l.codice === p.lanaCodice) : undefined;
    const automatica = laneCheStanno(profilo.lanaMm)[0];
    const l = scelta ?? automatica;
    if (l && l.spessoreMm > profilo.animaMm + 1e-9) {
      avvisi.push(`La lana scelta (${l.spessoreMm} mm) è più spessa dell'intercapedine (${profilo.animaMm} mm).`);
    }
    if (!l) {
      avvisi.push(`Nel Magazzino non c'è lana che stia in ${profilo.animaMm} mm di intercapedine: la voce indica solo i metri quadri.`);
    }
    voci.push({
      id: "lana",
      nome: l ? l.nome : `Lana minerale in intercapedine (${profilo.lanaMm} mm)`,
      codice: l?.codice,
      quantita: arrotonda(lana),
      unita: "m²",
      dettaglio: `intercapedine di ${profilo.animaMm} mm; densità e tipo (vetro/roccia) secondo acustica e fuoco`,
    });
  }

  /* --- finitura: stucco, nastro, rasatura (Regole) --- */
  voci.push(
    ...calcolaFinitura(netta * lati, {
      livello: p.livelloFinitura,
      rasaturaKgMq: p.rasaturaKgMq ?? (p.livelloFinitura === "Q3" ? rg.rasaturaQ3KgMqFaccia : p.livelloFinitura === "Q4" ? rg.rasaturaQ4KgMqFaccia : null),
      confezioneStuccoKg: p.confezioneStuccoKg,
      confezioneNastroM: p.confezioneNastroM,
      sfridoPercentuale: p.sfridoPercentuale,
      stuccoKgMqFaccia: rg.stuccoKgMqFaccia,
      nastroMMqFaccia: rg.nastroGiuntiMMqFaccia,
      codiceStucco: STUCCO_MAGAZZINO.codice,
      codiceNastro: NASTRO_GIUNTI_MAGAZZINO.codice,
    }),
  );
  if (p.livelloFinitura === "Q3" || p.livelloFinitura === "Q4") {
    avvisi.push(`Finitura ${p.livelloFinitura}: il consumo di rasatura non è nei manuali, è una regola modificabile (${p.rasaturaKgMq ?? (p.livelloFinitura === "Q3" ? rg.rasaturaQ3KgMqFaccia : rg.rasaturaQ4KgMqFaccia)} kg/m² per faccia).`);
  }
  avvisi.push("Nastro per giunti (Nastro microforato) e guarnizione delle guide (Nastro Monoadesivo) sono articoli del Magazzino da confermare: hanno altri nomi. I consumi sono regole modificabili.");
  if (p.aperture.length > 0) {
    avvisi.push("Aperture: profili di rinforzo (stipiti doppi, traversi) e montanti corti sono una stima basata sugli schemi tipici di posa; verifica con il progetto. Per porte tagliafuoco o pesanti servono profili speciali (es. asolato da 2 mm).");
  }
  if (H.max < 2.7) {
    avvisi.push("Per pareti sotto i 2,7 m il nastro biadesivo può sostituire i tasselli sulle guide (se non ci sono requisiti REI).");
  }

  return {
    superficieLordaMq: arrotonda(lorda),
    superficieNettaMq: arrotonda(netta),
    larghezzaTotaleM: arrotonda(L),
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
      spessori: { guidaMm: profilo.animaMm, montanteMm: profilo.profonditaMontanteMm, sistemaMm, lastreLatoMm, lati, totaleMm: spessoreFinito },
      schienaVersoLastra: piccolo,
      nomeGuida: profilo.nomeGuida,
      nomeMontante: profilo.nomeMontante,
    },
    suggerimento: sugg,
    voci,
    avvisi,
  };
}
