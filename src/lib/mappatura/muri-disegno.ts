// Disegno dei muri in scala (logica pura, coordinate in PIXEL dello schermo, y verso il basso).
// Ogni muro è una fascia con due bordi paralleli alla linea dei punti. Negli angoli i bordi dei due muri vicini
// si incontrano (giunto "a sbieco"/mitra): così lo spessore non sborda, qualunque sia l'allineamento dentro/fuori/centro.

import type { Punto } from "./geometria";

export type MuroPx = {
  a: Punto; // inizio (linea dei punti)
  b: Punto; // fine
  spessore: number; // px
  scarto: Punto; // spostamento della fascia rispetto alla linea dei punti (px): dentro/fuori/centro
};

// normale rivolta verso l'INTERNO della stanza per un lato con direzione (ux,uy); sgn = verso di giro della stanza
export function normaleInterna(ux: number, uy: number, sgn: number): Punto {
  return sgn > 0 ? { x: -uy, y: ux } : { x: uy, y: -ux };
}

export type AngoloMuro = { dentro: Punto; fuori: Punto }; // i due spigoli (bordo interno e bordo esterno) della fascia in quel punto

// Un bordo del muro: passa da "p" con direzione "u"
type Retta = { p: Punto; u: Punto };

function incrocio(r1: Retta, r2: Retta): Punto | null {
  const det = r1.u.x * r2.u.y - r1.u.y * r2.u.x;
  if (Math.abs(det) < 0.02) return null; // quasi paralleli
  const t = ((r2.p.x - r1.p.x) * r2.u.y - (r2.p.y - r1.p.y) * r2.u.x) / det;
  return { x: r1.p.x + r1.u.x * t, y: r1.p.y + r1.u.y * t };
}

// Per ogni lato di una stanza: gli spigoli di inizio e di fine della fascia.
// "sgn" = verso di giro della stanza (come segnoGiro). I giunti usano i bordi dei due muri che si incontrano.
export function angoliMuri(muri: MuroPx[], sgn: number): { inizio: AngoloMuro; fine: AngoloMuro }[] {
  const n = muri.length;
  const info = muri.map((m) => {
    const L = Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y) || 1;
    const u = { x: (m.b.x - m.a.x) / L, y: (m.b.y - m.a.y) / L };
    const nIn = normaleInterna(u.x, u.y, sgn);
    const mezzo = m.spessore / 2;
    const c = { x: m.a.x + m.scarto.x, y: m.a.y + m.scarto.y };
    return {
      u,
      dentro: { p: { x: c.x + nIn.x * mezzo, y: c.y + nIn.y * mezzo }, u } as Retta,
      fuori: { p: { x: c.x - nIn.x * mezzo, y: c.y - nIn.y * mezzo }, u } as Retta,
      mezzo,
    };
  });

  // spigolo all'inizio del muro i = giunto con il muro i-1
  const giunto = (prec: number, succ: number): AngoloMuro => {
    const P = info[prec];
    const S = info[succ];
    const limite = Math.max(P.mezzo, S.mezzo) * 2 * 4; // oltre 4 spessori (angolo molto acuto) si taglia dritto
    const scegli = (rp: Retta, rs: Retta): Punto => {
      const x = incrocio(rp, rs);
      if (x && Math.hypot(x.x - rs.p.x, x.y - rs.p.y) <= limite) return x;
      return rs.p; // muri allineati (o angolo troppo acuto): taglio perpendicolare
    };
    return { dentro: scegli(P.dentro, S.dentro), fuori: scegli(P.fuori, S.fuori) };
  };

  const out: { inizio: AngoloMuro; fine: AngoloMuro }[] = [];
  const inizi = muri.map((_, i) => giunto((i - 1 + n) % n, i));
  for (let i = 0; i < n; i++) {
    const successivo = inizi[(i + 1) % n];
    // al giunto con il muro che segue, il muro i prende gli spigoli calcolati su di lui (stessa retta)
    out.push({ inizio: inizi[i], fine: successivo });
  }
  return out;
}

// Poligono (4 punti) del tratto [t0,t1] di un muro (t = 0..1 lungo la linea dei punti).
// Agli estremi veri del muro (t=0, t=1) usa i giunti; ai bordi di un varco (porta/finestra) taglia dritto.
export function poligonoTratto(m: MuroPx, ang: { inizio: AngoloMuro; fine: AngoloMuro }, sgn: number, t0: number, t1: number): Punto[] {
  const L = Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y) || 1;
  const u = { x: (m.b.x - m.a.x) / L, y: (m.b.y - m.a.y) / L };
  const nIn = normaleInterna(u.x, u.y, sgn);
  const mezzo = m.spessore / 2;
  const taglio = (t: number): AngoloMuro => {
    const c = { x: m.a.x + (m.b.x - m.a.x) * t + m.scarto.x, y: m.a.y + (m.b.y - m.a.y) * t + m.scarto.y };
    return { dentro: { x: c.x + nIn.x * mezzo, y: c.y + nIn.y * mezzo }, fuori: { x: c.x - nIn.x * mezzo, y: c.y - nIn.y * mezzo } };
  };
  const s = t0 <= 0 ? ang.inizio : taglio(t0);
  const e = t1 >= 1 ? ang.fine : taglio(t1);
  return [s.fuori, e.fuori, e.dentro, s.dentro];
}
