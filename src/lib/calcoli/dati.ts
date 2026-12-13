/**
 * Tabelle tecniche usate dai calcoli.
 *
 * Fonti: manuali tecnici di posa (profili, interassi, taglio dei montanti,
 * interassi di pendini e profili per classe di carico, altezze massime e consumi medi per m²).
 * Sono valori medi di riferimento: vanno verificati con i prodotti realmente usati.
 *
 * In futuro queste tabelle potranno arrivare dal magazzino/da un database.
 */

export type Sezione = "C50" | "C75" | "C100" | "C150";
export const SEZIONI: Sezione[] = ["C50", "C75", "C100", "C150"];

/** Interassi (cm) presenti nelle tabelle, dal più largo al più stretto */
export const PASSI_TABELLA = [60, 40, 30] as const;

/** Tipo di montante: i profili C a sezione "grande" oppure il 49x27 (per contropareti e soffitti) */
export type TipoMontante = Sezione | "M49x27";

export type ProfiloDati = {
  /** Larghezza dell'anima della GUIDA (mm): è la profondità del sistema, a cui si sommano le lastre */
  animaMm: number;
  /** Profondità del montante (mm), cioè quanto sta dentro la guida */
  profonditaMontanteMm: number;
  /** Nome sintetico della guida e del montante, per la distinta */
  nomeGuida: string;
  nomeMontante: string;
  /** Chiave del montante nel catalogo del Magazzino ("larghezza x ala") */
  chiaveMontante: string;
  /** Spessore consigliato della lana in intercapedine (mm) */
  lanaMm: number;
  /** Lunghezze commerciali montante (m) per spessore acciaio 0,6 mm (articoli del Magazzino) */
  montante06M: number[];
  /** Lunghezze commerciali montante (m) per spessore acciaio 0,8 mm (nessuna a Magazzino) */
  montante08M: number[];
  /** Lunghezze commerciali guida (m) */
  guidaM: number[];
  /** Peso relativo (costo) usato solo per scegliere il profilo più conveniente [STIMA] */
  pesoCosto: number;
};

/** Le lunghezze delle barre sono quelle degli articoli del Magazzino (vedi catalogo-magazzino.ts) */
export const PROFILI: Record<Sezione, ProfiloDati> = {
  C50: { animaMm: 50, profonditaMontanteMm: 49, nomeGuida: "Guida U 50/40", nomeMontante: "Montante C 50/50", chiaveMontante: "49x50", lanaMm: 40, montante06M: [3, 3.5, 4], montante08M: [], guidaM: [3, 4], pesoCosto: 1 },
  C75: { animaMm: 75, profonditaMontanteMm: 74, nomeGuida: "Guida U 75/40", nomeMontante: "Montante C 75/50", chiaveMontante: "74x50", lanaMm: 60, montante06M: [2.5, 2.8, 3, 3.2, 3.5, 4], montante08M: [], guidaM: [3, 4], pesoCosto: 1.2 },
  C100: { animaMm: 100, profonditaMontanteMm: 99, nomeGuida: "Guida U 100/40", nomeMontante: "Montante C 100/50", chiaveMontante: "99x50", lanaMm: 80, montante06M: [3, 3.5, 4, 5, 6], montante08M: [], guidaM: [3, 4], pesoCosto: 1.4 },
  C150: { animaMm: 150, profonditaMontanteMm: 149, nomeGuida: "Guida U 150/40", nomeMontante: "Montante C 150/50", chiaveMontante: "149x50", lanaMm: 140, montante06M: [2.8, 4, 5, 6, 7, 7.4], montante08M: [], guidaM: [4], pesoCosto: 1.8 },
};

/**
 * Montante 49x27 con guida 28x30: pensato per contropareti e soffitti, dove serve poco spessore.
 * Il montante sta con la SCHIENA (il lato largo 49 mm) rivolta verso la lastra da avvitare e i 27 mm di
 * profondità dentro la guida da 28 mm: lo spessore del sistema è quello della guida (28 mm) più le lastre.
 */
export const PROFILO_49X27: ProfiloDati = {
  animaMm: 28,
  profonditaMontanteMm: 27,
  nomeGuida: "Guida U 28/30",
  nomeMontante: "Montante C 49x27",
  chiaveMontante: "49x27",
  lanaMm: 25,
  montante06M: [3, 3.5, 4],
  montante08M: [],
  guidaM: [3, 4],
  pesoCosto: 0.8,
};

export const profiloDi = (t: TipoMontante): ProfiloDati => (t === "M49x27" ? PROFILO_49X27 : PROFILI[t]);

type Riga = { singoli: [number, number, number]; dorso: [number, number, number] };

/**
 * Altezza massima (m) per sezione, tipo di montanti e interasse 60 / 40 / 30 cm.
 * Tabella tecnica: pareti a singola orditura, 1 lastra da 12,5 mm per lato.
 */
export const HMAX_1_LASTRA: Record<Sezione, Riga> = {
  C50: { singoli: [2.1, 2.4, 2.7], dorso: [2.7, 3.3, 3.7] },
  C75: { singoli: [3.7, 4.5, 5.0], dorso: [5.0, 5.5, 5.8] },
  C100: { singoli: [5.0, 5.7, 6.2], dorso: [6.2, 7.0, 7.5] },
  C150: { singoli: [7.2, 7.9, 8.5], dorso: [8.5, 9.6, 10.5] },
};

/** Come sopra con 2 lastre da 12,5 mm per lato. */
export const HMAX_2_LASTRE: Record<Sezione, Riga> = {
  C50: { singoli: [3.1, 3.4, 3.5], dorso: [3.5, 4.3, 4.7] },
  C75: { singoli: [4.7, 5.5, 5.7], dorso: [5.7, 6.4, 6.7] },
  C100: { singoli: [6.3, 6.8, 7.2], dorso: [7.2, 7.8, 8.2] },
  C150: { singoli: [8.0, 8.7, 9.2], dorso: [9.2, 10.2, 11.0] },
};

/** Con una sola lastra per lato si consiglia di non superare 5,0 m. */
export const HMAX_CONSIGLIATA_1_LASTRA = 5.0;

/** Metri di montante per m² di parete (singoli), interasse 60 / 40 / 30. */
export const MONTANTI_M_MQ: [number, number][] = [
  [30, 3.5],
  [40, 2.6],
  [60, 1.8],
];

/**
 * Viti per m² di parete PER FACCIA (il valore del manuale è per 2 facce, qui è dimezzato).
 * Indici: interasse 60 / 40 / 30 cm.
 */
export const VITI_MQ_FACCIA = {
  /** parete con 1 sola lastra per lato */
  unStrato: { singoli: [10, 12.5, 17.5], dorso: [15, 20, 25] },
  /** primo strato quando le lastre sono 2 o più */
  primoStrato: { singoli: [5, 7.5, 7.5], dorso: [7.5, 10, 15] },
  /** strati successivi al primo */
  stratiSuccessivi: { singoli: [10, 12.5, 17.5], dorso: [15, 20, 25] },
} as const;

/** Classi di carico del controsoffitto (kg/m²) */
export const CLASSI_CARICO = [15, 30, 50, 65] as const;
export type ClasseCarico = (typeof CLASSI_CARICO)[number];

/** orditura singola: distanza pendini a (mm) per interasse profili c e classe di carico 15/30/50/65 */
export const PENDINI_SINGOLA_MM: Record<400 | 500, [number, number, number, number]> = {
  500: [1000, 900, 750, 500],
  400: [1200, 1000, 900, 600],
};

/** doppia orditura: per interasse orditura primaria b (mm) -> distanza pendini a per classe 15/30/50/65; null = non ammesso */
export const PENDINI_DOPPIA_MM: { b: number; a: (number | null)[] }[] = [
  { b: 500, a: [1200, 950, 800, 750] },
  { b: 600, a: [1150, 900, 750, 700] },
  { b: 700, a: [1100, 850, 700, 650] },
  { b: 800, a: [1050, 800, 700, null] },
  { b: 900, a: [1000, 800, null, null] },
  { b: 1000, a: [950, 750, null, null] },
  { b: 1100, a: [900, 750, null, null] },
  { b: 1200, a: [900, null, null, null] },
];
