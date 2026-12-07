// Progetto di rilievo: più stanze, ognuna con misure "abbozzate" o "verificate".
// Logica pura (nessun React, nessun browser) e salvabile in JSON. Misure in METRI.

import { area, distanza, perimetro, type Apertura, type Punto } from "./geometria";

export type StatoLato = "abbozzata" | "verificata";

export type Stanza = {
  id: string;
  nome: string;
  punti: Punto[]; // forma attuale
  originali: Punto[]; // forma al momento della creazione (per "ripristina")
  stati: StatoLato[]; // uno per lato: lato i = dal punto i al punto i+1
  aperture: Apertura[];
  dubbi: number[]; // angoli presi con tracciamento ridotto (solo AR)
  metodo: string; // "realtà aumentata" | "inserimento manuale"
};

export type Progetto = {
  versione: 1;
  stanze: Stanza[];
  corrente: string | null; // id della stanza aperta
};

export const CHIAVE_SALVATAGGIO = "strumenti-di-calcolo:rilievo:v1";

export function nuovoId(): string {
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function progettoVuoto(): Progetto {
  return { versione: 1, stanze: [], corrente: null };
}

// Crea una stanza dalla forma rilevata: all'inizio tutte le misure sono "abbozzate"
export function creaStanza(nome: string, punti: Punto[], metodo: string, dubbi: number[] = []): Stanza {
  const copia = punti.map((p) => ({ x: p.x, y: p.y }));
  return {
    id: nuovoId(),
    nome,
    punti: copia,
    originali: copia.map((p) => ({ ...p })),
    stati: copia.map(() => "abbozzata" as StatoLato),
    aperture: [],
    dubbi,
    metodo,
  };
}

// Dopo una modifica ai punti, i lati toccati tornano "abbozzati"
// (se sposti un angolo, i due lati attaccati cambiano lunghezza).
export function invalidaLatiDiPunto(stati: StatoLato[], indicePunto: number): StatoLato[] {
  const n = stati.length;
  const out = [...stati];
  out[indicePunto] = "abbozzata";
  out[(indicePunto - 1 + n) % n] = "abbozzata";
  return out;
}

// Divide il lato i a metà con un nuovo angolo (utile per le pareti curve: si approssimano a segmenti).
// Le aperture seguono il lato in cui cadono; gli stati dei due mezzi lati tornano "abbozzati".
export function dividiLato(s: Stanza, i: number): Stanza {
  const n = s.punti.length;
  const a = s.punti[i];
  const b = s.punti[(i + 1) % n];
  const meta = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const mezzo = distanza(a, b) / 2;

  const punti = [...s.punti.slice(0, i + 1), meta, ...s.punti.slice(i + 1)];
  const stati: StatoLato[] = [...s.stati.slice(0, i), "abbozzata", "abbozzata", ...s.stati.slice(i + 1)];
  const dubbi = s.dubbi.map((d) => (d > i ? d + 1 : d));

  const aperture = s.aperture.map((ap) => {
    if (ap.lato > i) return { ...ap, lato: ap.lato + 1 };
    if (ap.lato < i) return ap;
    const centro = ap.posizione + ap.larghezza / 2;
    if (centro < mezzo) {
      // resta sul primo mezzo lato, ridotta se sporge oltre la metà
      return { ...ap, larghezza: Math.max(0.05, Math.min(ap.larghezza, mezzo - ap.posizione)) };
    }
    const pos = Math.max(0, ap.posizione - mezzo);
    return { ...ap, lato: i + 1, posizione: pos, larghezza: Math.min(ap.larghezza, mezzo - pos) };
  });

  return { ...s, punti, stati, aperture, dubbi, originali: punti.map((p) => ({ ...p })) };
}

export type RigaRiepilogo = {
  id: string;
  nome: string;
  area: number;
  perimetro: number;
  verificati: number;
  lati: number;
  aperture: number;
};

export function riepilogo(p: Progetto): { righe: RigaRiepilogo[]; areaTotale: number } {
  const righe = p.stanze.map((s) => ({
    id: s.id,
    nome: s.nome.trim() || "Senza nome",
    area: area(s.punti),
    perimetro: perimetro(s.punti),
    verificati: s.stati.filter((x) => x === "verificata").length,
    lati: s.stati.length,
    aperture: s.aperture.length,
  }));
  return { righe, areaTotale: righe.reduce((t, r) => t + r.area, 0) };
}

// ---- Lettura sicura di un file salvato / importato ----

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const punto = (v: unknown): v is Punto => !!v && num((v as Punto).x) && num((v as Punto).y);

function leggiStanza(v: unknown): Stanza | null {
  const s = v as Partial<Stanza> | null;
  if (!s || typeof s !== "object" || !Array.isArray(s.punti) || s.punti.length < 3 || !s.punti.every(punto)) return null;
  const n = s.punti.length;
  const stati: StatoLato[] = Array.from({ length: n }, (_, i) => (s.stati?.[i] === "verificata" ? "verificata" : "abbozzata"));
  const aperture = (Array.isArray(s.aperture) ? s.aperture : []).filter(
    (a): a is Apertura =>
      !!a &&
      num(a.id) &&
      Number.isInteger(a.lato) &&
      a.lato >= 0 &&
      a.lato < n &&
      (a.tipo === "porta" || a.tipo === "finestra") &&
      num(a.posizione) &&
      num(a.larghezza),
  );
  const copia = (pp: Punto[]) => pp.map((p) => ({ x: p.x, y: p.y }));
  const originali =
    Array.isArray(s.originali) && s.originali.length === n && s.originali.every(punto) ? copia(s.originali) : copia(s.punti);
  return {
    id: typeof s.id === "string" && s.id ? s.id : nuovoId(),
    nome: typeof s.nome === "string" ? s.nome : "",
    punti: copia(s.punti),
    originali,
    stati,
    aperture,
    dubbi: Array.isArray(s.dubbi) ? s.dubbi.filter((d) => Number.isInteger(d) && d >= 0 && d < n) : [],
    metodo: typeof s.metodo === "string" ? s.metodo : "inserimento manuale",
  };
}

// Restituisce le stanze valide di un testo JSON (null se il file non è un rilievo)
export function leggiProgetto(testo: string): Progetto | null {
  try {
    const d = JSON.parse(testo) as Partial<Progetto>;
    if (!d || d.versione !== 1 || !Array.isArray(d.stanze)) return null;
    const stanze = d.stanze.map(leggiStanza).filter((s): s is Stanza => s !== null);
    // id unici
    const visti = new Set<string>();
    for (const s of stanze) {
      while (visti.has(s.id)) s.id = nuovoId();
      visti.add(s.id);
    }
    const corrente = stanze.some((s) => s.id === d.corrente) ? (d.corrente as string) : (stanze[0]?.id ?? null);
    return { versione: 1, stanze, corrente };
  } catch {
    return null;
  }
}
