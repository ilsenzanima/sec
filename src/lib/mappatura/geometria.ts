// Logica pura della mappatura stanza (nessun React, nessun browser):
// così si può riusare e testare facilmente. Tutte le misure sono in METRI.

export type Punto = { x: number; y: number };

export function distanza(a: Punto, b: Punto): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

// Lunghezza di ogni lato (l'ultimo lato chiude sul primo punto)
export function lunghezzeLati(punti: Punto[]): number[] {
  return punti.map((p, i) => distanza(p, punti[(i + 1) % punti.length]));
}

export function perimetro(punti: Punto[]): number {
  return lunghezzeLati(punti).reduce((s, l) => s + l, 0);
}

// Area con la formula di Gauss (shoelace). Sempre positiva.
export function area(punti: Punto[]): number {
  if (punti.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < punti.length; i++) {
    const a = punti[i];
    const b = punti[(i + 1) % punti.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

// Formati per il testo: "3,25 m" e "12,40 m²" (virgola all'italiana)
// Unità di visualizzazione scelta dall'utente (le misure interne restano sempre in metri)
export type Unita = "mm" | "cm" | "m";
let unitaCorrente: Unita = "m";
export function impostaUnita(u: Unita) {
  unitaCorrente = u;
}
export function unitaAttuale(): Unita {
  return unitaCorrente;
}

// Una lunghezza in metri scritta nell'unità scelta: "3,25 m", "325 cm", "3250 mm"
export function fmtMetri(v: number, u: Unita = unitaCorrente): string {
  if (u === "mm") return `${Math.round(v * 1000)} mm`;
  if (u === "cm") return `${Math.round(v * 100)} cm`;
  return `${v.toFixed(2).replace(".", ",")} m`;
}

// Per i materiali si arrotonda sempre PER ECCESSO (meglio un pezzo in più che uno in meno)
export function arrotondaEccesso(v: number, u: Unita = unitaCorrente): number {
  const f = u === "mm" ? 1000 : u === "cm" ? 100 : 100; // in metri: al centimetro
  return Math.ceil(v * f - 1e-9) / f;
}
export function fmtMq(v: number): string {
  return `${v.toFixed(2).replace(".", ",")} m²`;
}

// Costruisce i punti camminando lungo i lati (ripiego senza AR).
// lati[i] = lunghezza in m del lato i; angoli[i] = di quanti gradi si gira
// dopo il lato i (90 = angolo retto, verso destra guardando dall'alto).
// Restituisce i vertici e lo "scarto di chiusura": quanto manca per tornare
// al punto di partenza (0 = la figura chiude perfettamente).
export function puntiDaLati(
  lati: number[],
  angoli: number[],
): { punti: Punto[]; scartoChiusura: number } {
  const tutti: Punto[] = [{ x: 0, y: 0 }];
  let dir = 0; // 0 gradi = verso destra
  for (let i = 0; i < lati.length; i++) {
    const p = tutti[tutti.length - 1];
    tutti.push({
      x: p.x + lati[i] * Math.cos(dir),
      y: p.y + lati[i] * Math.sin(dir),
    });
    dir += ((angoli[i] ?? 90) * Math.PI) / 180;
  }
  const scartoChiusura = distanza(tutti[tutti.length - 1], tutti[0]);
  // L'ultimo punto dovrebbe coincidere col primo: lo togliamo
  return { punti: tutti.slice(0, -1), scartoChiusura };
}

// ---- Disegno della piantina (condiviso da SVG e PDF) ----

export type LatoDisegno = {
  lunghezza: number;
  // posizione del testo della quota, già spostata verso l'esterno
  testo: { x: number; y: number; angolo: number };
};

export type Piantina = {
  punti: Punto[]; // vertici in unità di disegno (px o mm)
  lati: LatoDisegno[];
  area: number;
  perimetro: number;
  scala: number; // unità di disegno per metro
};

// Adatta la stanza al riquadro largo×alto e calcola le quote.
// 1) ruota la stanza in modo che il primo lato sia dritto (orizzontale)
// 2) la porta nel quadrante positivo (angolo in alto a sinistra a 0,0)
// 3) la scala nel riquadro lasciando un margine (frazione, es. 0.06 = 6%)
// "rotFissa" (radianti) blocca la rotazione, utile mentre si trascina un angolo.
export function costruisciPiantina(
  punti: Punto[],
  largo: number,
  alto: number,
  margine: number,
  distanzaQuota: number,
  rotFissa?: number,
): Piantina & { rot: number } {
  const marg = margine < 1 ? margine * Math.min(largo, alto) : margine;
  const rot =
    rotFissa ??
    (punti.length > 1 ? -Math.atan2(punti[1].y - punti[0].y, punti[1].x - punti[0].x) : 0);
  const c = Math.cos(rot);
  const sn = Math.sin(rot);
  const ruotati = punti.map((p) => ({ x: p.x * c - p.y * sn, y: p.x * sn + p.y * c }));
  const xs = ruotati.map((p) => p.x);
  const ys = ruotati.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(Math.max(...xs) - minX, 0.01);
  const h = Math.max(Math.max(...ys) - minY, 0.01);
  const scala = Math.min((largo - 2 * marg) / w, (alto - 2 * marg) / h);
  const offX = (largo - w * scala) / 2;
  const offY = (alto - h * scala) / 2;
  const pts = ruotati.map((p) => ({
    x: offX + (p.x - minX) * scala,
    y: offY + (p.y - minY) * scala,
  }));

  // Verso del giro: serve per sapere da che parte è "l'esterno"
  let s = 0;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  });
  const segno = s >= 0 ? 1 : -1;

  const lati: LatoDisegno[] = pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    // normale verso l'esterno
    const nx = (dy / len) * segno;
    const ny = (-dx / len) * segno;
    let angolo = (Math.atan2(dy, dx) * 180) / Math.PI;
    // testo sempre leggibile (mai a testa in giù)
    if (angolo > 90) angolo -= 180;
    if (angolo <= -90) angolo += 180;
    return {
      lunghezza: distanza(punti[i], punti[(i + 1) % punti.length]),
      testo: {
        x: (a.x + b.x) / 2 + nx * distanzaQuota,
        y: (a.y + b.y) / 2 + ny * distanzaQuota,
        angolo,
      },
    };
  });

  return { punti: pts, lati, area: area(punti), perimetro: perimetro(punti), scala, rot };
}

// Porte e finestre: stanno SU un lato senza spezzarlo.
// lato i = dall'angolo i all'angolo i+1 (si conta da 0). posizione = metri dall'inizio del lato.
// "passaggio" = foro nel muro senza serramento (varco)
// "riferimento" = punto intermedio sul muro (larghezza 0): non lo spezza, serve da riferimento (es. quota del tetto)
export type TipoApertura = "porta" | "finestra" | "passaggio" | "riferimento";

export const NOME_APERTURA: Record<TipoApertura, string> = { porta: "Porta", finestra: "Finestra", passaggio: "Foro passaggio", riferimento: "Punto di riferimento" };

export type Apertura = {
  id: number;
  lato: number;
  tipo: TipoApertura;
  posizione: number; // m dall'angolo di inizio del lato al bordo dell'apertura
  larghezza: number; // m
  altezza?: number; // m (facoltativa)
  davanzale?: number; // m da terra (finestre)
  // solo porte: da che parte ha la cerniera, guardando il muro da DENTRO la stanza, e verso dove si apre
  cerniera?: "sinistra" | "destra";
  verso?: "interno" | "esterno";
};

// Tratto dell'apertura sul lato, in frazione 0-1 della lunghezza (sempre dentro il lato)
export function trattoApertura(a: Apertura, lunghezzaLato: number): [number, number] {
  if (!(lunghezzaLato > 0)) return [0, 0];
  const t0 = Math.min(Math.max(a.posizione / lunghezzaLato, 0), 1);
  const t1 = Math.min(Math.max((a.posizione + a.larghezza) / lunghezzaLato, 0), 1);
  return [t0, t1];
}

// Sigla "P1", "F2": numerata per tipo, nell'ordine di inserimento
export function sigle(aperture: Apertura[]): Record<number, string> {
  let p = 0;
  let f = 0;
  let v = 0;
  let r = 0;
  const out: Record<number, string> = {};
  aperture.forEach((a) => {
    out[a.id] = a.tipo === "porta" ? `P${++p}` : a.tipo === "finestra" ? `F${++f}` : a.tipo === "riferimento" ? `R${++r}` : `V${++v}`;
  });
  return out;
}

export function descriviApertura(a: Apertura, sigla: string): string {
  const m = (v: number) => `${v.toFixed(2).replace(".", ",")} m`;
  return `${sigla} · ${NOME_APERTURA[a.tipo]} · lato ${a.lato + 1} · a ${m(a.posizione)} dall'angolo ${a.lato + 1}${a.tipo === "riferimento" ? "" : ` · larga ${m(a.larghezza)}`}${a.altezza ? ` · alta ${m(a.altezza)}` : ""}`;
}
