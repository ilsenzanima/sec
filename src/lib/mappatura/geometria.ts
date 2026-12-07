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
export function fmtMetri(v: number): string {
  return `${v.toFixed(2).replace(".", ",")} m`;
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

// Adatta la stanza al riquadro largo×alto (con margine) e calcola le quote.
export function costruisciPiantina(
  punti: Punto[],
  largo: number,
  alto: number,
  margine: number,
  distanzaQuota: number,
): Piantina {
  const xs = punti.map((p) => p.x);
  const ys = punti.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(Math.max(...xs) - minX, 0.01);
  const h = Math.max(Math.max(...ys) - minY, 0.01);
  const scala = Math.min((largo - 2 * margine) / w, (alto - 2 * margine) / h);
  const offX = (largo - w * scala) / 2;
  const offY = (alto - h * scala) / 2;
  const pts = punti.map((p) => ({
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
    if (angolo < -90) angolo += 180;
    return {
      lunghezza: distanza(punti[i], punti[(i + 1) % punti.length]),
      testo: {
        x: (a.x + b.x) / 2 + nx * distanzaQuota,
        y: (a.y + b.y) / 2 + ny * distanzaQuota,
        angolo,
      },
    };
  });

  return { punti: pts, lati, area: area(punti), perimetro: perimetro(punti), scala };
}

// Porte e finestre: stanno SU un lato senza spezzarlo.
// lato i = dall'angolo i all'angolo i+1 (si conta da 0). posizione = metri dall'inizio del lato.
export type Apertura = {
  id: number;
  lato: number;
  tipo: "porta" | "finestra";
  posizione: number; // m dall'angolo di inizio del lato al bordo dell'apertura
  larghezza: number; // m
  altezza?: number; // m (facoltativa)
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
  const out: Record<number, string> = {};
  aperture.forEach((a) => {
    out[a.id] = a.tipo === "porta" ? `P${++p}` : `F${++f}`;
  });
  return out;
}

export function descriviApertura(a: Apertura, sigla: string): string {
  const m = (v: number) => `${v.toFixed(2).replace(".", ",")} m`;
  return `${sigla} · ${a.tipo === "porta" ? "Porta" : "Finestra"} · lato ${a.lato + 1} · a ${m(a.posizione)} dall'angolo ${a.lato + 1} · larga ${m(a.larghezza)}${a.altezza ? ` · alta ${m(a.altezza)}` : ""}`;
}
