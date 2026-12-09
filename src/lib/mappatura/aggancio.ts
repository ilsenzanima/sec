// Aggancio (snap) e passaggio tra coordinate della stanza e coordinate "del mondo" (la pianta d'insieme).
// Logica pura, tutte le misure in METRI.

import { distanza, type Punto } from "./geometria";

// Posizione di una stanza nella pianta d'insieme: ruota di "rotazione" (radianti) e poi trasla di "origine".
export type Posa = { origine: Punto; rotazione: number };

// Raggio di cattura predefinito: circa 2 cm (15 unità ≈ mm in Planner 5D)
export const RAGGIO_AGGANCIO = 0.02;
// Due punti più vicini di così (3 mm) si considerano "lo stesso punto" (angolo condiviso)
export const TOLLERANZA_COINCIDENZA = 0.003;

export function aMondo(s: Posa, p: Punto): Punto {
  const c = Math.cos(s.rotazione);
  const sn = Math.sin(s.rotazione);
  return { x: s.origine.x + p.x * c - p.y * sn, y: s.origine.y + p.x * sn + p.y * c };
}

export function daMondo(s: Posa, w: Punto): Punto {
  const c = Math.cos(s.rotazione);
  const sn = Math.sin(s.rotazione);
  const dx = w.x - s.origine.x;
  const dy = w.y - s.origine.y;
  return { x: dx * c + dy * sn, y: -dx * sn + dy * c };
}

// Punto più vicino a p sul segmento a-b. t = metri dall'inizio del segmento.
export function proiettaSuSegmento(p: Punto, a: Punto, b: Punto): { punto: Punto; t: number; distanza: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const u = l2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  const punto = { x: a.x + dx * u, y: a.y + dy * u };
  return { punto, t: u * Math.sqrt(l2), distanza: distanza(p, punto) };
}

// Il lato (della linea centrale del muro) più vicino a un punto
export function latoPiuVicino(punti: Punto[], p: Punto): { lato: number; t: number; distanza: number } {
  let meglio = { lato: 0, t: 0, distanza: Infinity };
  punti.forEach((a, i) => {
    const r = proiettaSuSegmento(p, a, punti[(i + 1) % punti.length]);
    if (r.distanza < meglio.distanza) meglio = { lato: i, t: r.t, distanza: r.distanza };
  });
  return meglio;
}

export type Lato = [Punto, Punto];

export type OpzioniAggancio = {
  raggio: number; // metri
  griglia: number | null; // passo in metri, null = senza griglia
};

export type Guida = { punto: Punto; tipo: "punto" | "lato" | "griglia" } | null;

const aGriglia = (v: number, passo: number) => Math.round(v / passo) * passo;

// Aggancia UN punto (in coordinate mondo): prima ai punti fermi, poi ai lati, poi alla griglia.
export function agganciaPunto(
  w: Punto,
  punti: Punto[],
  lati: Lato[],
  o: OpzioniAggancio,
): { punto: Punto; guida: Guida } {
  let best: Punto | null = null;
  let dBest = o.raggio;
  for (const q of punti) {
    const d = distanza(w, q);
    if (d <= dBest) {
      dBest = d;
      best = q;
    }
  }
  if (best) return { punto: { ...best }, guida: { punto: best, tipo: "punto" } };

  let sul: Punto | null = null;
  dBest = o.raggio;
  for (const [a, b] of lati) {
    const r = proiettaSuSegmento(w, a, b);
    if (r.distanza <= dBest) {
      dBest = r.distanza;
      sul = r.punto;
    }
  }
  if (sul) return { punto: sul, guida: { punto: sul, tipo: "lato" } };

  if (o.griglia && o.griglia > 0) {
    const g = { x: aGriglia(w.x, o.griglia), y: aGriglia(w.y, o.griglia) };
    return { punto: g, guida: { punto: g, tipo: "griglia" } };
  }
  return { punto: w, guida: null };
}

// Aggancia una stanza intera mentre si trascina: restituisce lo spostamento extra da aggiungere
// perché uno dei suoi angoli finisca sopra un angolo fermo (o sopra un lato fermo, o sulla griglia).
export function agganciaStanza(
  vertici: Punto[],
  punti: Punto[],
  lati: Lato[],
  o: OpzioniAggancio,
): { dx: number; dy: number; guida: Guida } {
  let migliore: { dx: number; dy: number; d: number; guida: Guida } | null = null;
  for (const v of vertici) {
    for (const q of punti) {
      const d = distanza(v, q);
      if (d <= o.raggio && (!migliore || d < migliore.d)) {
        migliore = { dx: q.x - v.x, dy: q.y - v.y, d, guida: { punto: q, tipo: "punto" } };
      }
    }
  }
  if (migliore) return migliore;
  for (const v of vertici) {
    for (const [a, b] of lati) {
      const r = proiettaSuSegmento(v, a, b);
      if (r.distanza <= o.raggio && (!migliore || r.distanza < migliore.d)) {
        migliore = {
          dx: r.punto.x - v.x,
          dy: r.punto.y - v.y,
          d: r.distanza,
          guida: { punto: r.punto, tipo: "lato" },
        };
      }
    }
  }
  if (migliore) return migliore;
  if (o.griglia && o.griglia > 0 && vertici.length) {
    const v = vertici[0];
    const g = { x: aGriglia(v.x, o.griglia), y: aGriglia(v.y, o.griglia) };
    return { dx: g.x - v.x, dy: g.y - v.y, guida: { punto: g, tipo: "griglia" } };
  }
  return { dx: 0, dy: 0, guida: null };
}

// Shift mentre si trascina: il movimento si blocca su una sola direzione, quella (tra assi orizzontale/verticale e
// direzioni extra, es. i muri vicini) più vicina a dove si sta andando. Restituisce lo spostamento già vincolato.
export function vincolaMovimento(delta: Punto, extra: Punto[] = []): { delta: Punto; dir: Punto } {
  const dirs: Punto[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
  for (const e of extra) {
    const l = Math.hypot(e.x, e.y);
    if (l > 1e-9) dirs.push({ x: e.x / l, y: e.y / l });
  }
  let best = dirs[0];
  let bestAbs = -1;
  for (const d of dirs) {
    const a = Math.abs(delta.x * d.x + delta.y * d.y);
    if (a > bestAbs + 1e-12) {
      bestAbs = a;
      best = d;
    }
  }
  const t = delta.x * best.x + delta.y * best.y;
  return { delta: { x: best.x * t, y: best.y * t }, dir: best };
}
