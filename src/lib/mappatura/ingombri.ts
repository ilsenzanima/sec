// Ingombri (es. contropareti) lungo i muri di una stanza e misure nette. Solo geometria pura, in METRI.
// Un'ingombro è una fascia che parte dalla faccia interna del muro e va verso la stanza.
// Agli incroci tra due fasce quella con `priorita` più bassa (la più vecchia) arriva fino al muro vicino,
// l'altra si ferma sulla faccia interna della prima: l'angolo è coperto una volta sola.

import { allineamentoDi, puntiMondo, spessoreDi, type Progetto, type Stanza } from "./progetto";
import { distanza } from "./geometria";

type Punto = { x: number; y: number };
type Retta = { x: number; y: number; ux: number; uy: number };

export type Ingombro = { id: string; stanzaId: string; lato: number; spessoreM: number; priorita: number };
export type NetteMuro = { spessoreMuroM: number; /** lungo la faccia del muro */ lungM: number; /** lungo la faccia finita verso la stanza */ internaM: number };

// normale verso l'INTERNO della stanza (coordinate con y verso il basso, come lo schermo)
function interno(ux: number, uy: number, sgn: number): Punto {
  return sgn > 0 ? { x: -uy, y: ux } : { x: uy, y: -ux };
}
function segnoGiro(w: Punto[]): number {
  let a = 0;
  w.forEach((p, i) => {
    const q = w[(i + 1) % w.length];
    a += p.x * q.y - q.x * p.y;
  });
  return a >= 0 ? 1 : -1;
}

// Spostamento del muro rispetto alla linea dei punti (allineamento dentro/fuori), in metri: stessa regola del disegno dei muri
function spostamento(prog: Progetto, stanza: Stanza, i: number, w: Punto[], sgn: number): Punto {
  const id = stanza.muri[i];
  const al = allineamentoDi(prog, id);
  if (al === "centro") return { x: 0, y: 0 };
  // mezzo spessore "normale": il più sottile tra i muri delle stanze che usano questo muro
  let meta = Infinity;
  for (const s of prog.stanze) {
    if (!s.muri.includes(id)) continue;
    meta = Math.min(meta, Math.min(...s.muri.map((m) => spessoreDi(prog, m))) / 2);
  }
  const a = w[i];
  const b = w[(i + 1) % w.length];
  const ln = distanza(a, b) || 1;
  const n = interno((b.x - a.x) / ln, (b.y - a.y) / ln, sgn);
  const d = (spessoreDi(prog, id) / 2 - (Number.isFinite(meta) ? meta : 0)) * (al === "interno" ? 1 : -1);
  return { x: n.x * d, y: n.y * d };
}

function incrocio(A: Retta, B: Retta, ripiego: Punto): Punto {
  const den = A.ux * B.uy - A.uy * B.ux;
  if (Math.abs(den) < 1e-9) return ripiego;
  const t = ((B.x - A.x) * B.uy - (B.y - A.y) * B.ux) / den;
  return { x: A.x + A.ux * t, y: A.y + A.uy * t };
}

/**
 * Tratto della faccia di un muro, spostata di `dM` metri dalla linea del muro verso la stanza, tra i muri vicini.
 * Se un muro vicino ha un ingombro con priorità < `prioMax`, il tratto si ferma sulla faccia interna di quell'ingombro.
 */
export function trattoFacciaM(prog: Progetto, stanza: Stanza, lato: number, dM: number, prioMax: number, ingombri: Ingombro[]): [Punto, Punto] | null {
  const w = puntiMondo(stanza);
  const n = w.length;
  if (n < 3 || !w[lato]) return null;
  const sgn = segnoGiro(w);
  const faccia = (i: number, dd: number): Retta => {
    const a = w[i];
    const b = w[(i + 1) % n];
    const ln = distanza(a, b) || 1;
    const ux = (b.x - a.x) / ln;
    const uy = (b.y - a.y) / ln;
    const nn = interno(ux, uy, sgn);
    const sc = spostamento(prog, stanza, i, w, sgn);
    return { x: a.x + sc.x + nn.x * dd, y: a.y + sc.y + nn.y * dd, ux, uy };
  };
  const mezzo = (i: number) => spessoreDi(prog, stanza.muri[i]) / 2;
  const extra = (i: number) => Math.max(0, ...ingombri.filter((o) => o.stanzaId === stanza.id && o.lato === i && o.priorita < prioMax).map((o) => o.spessoreM));
  const prec = (lato + n - 1) % n;
  const succ = (lato + 1) % n;
  const mia = faccia(lato, dM);
  const lung = distanza(w[lato], w[succ]);
  return [
    incrocio(mia, faccia(prec, mezzo(prec) + extra(prec)), { x: mia.x, y: mia.y }),
    incrocio(mia, faccia(succ, mezzo(succ) + extra(succ)), { x: mia.x + mia.ux * lung, y: mia.y + mia.uy * lung }),
  ];
}

const lunghezza = (t: [Punto, Punto] | null) => (t ? distanza(t[0], t[1]) : 0);

/** Misure nette di un muro: sulla faccia del muro (per il calcolo) e sulla faccia finita verso la stanza (la nuova quota). */
export function misureNetteM(prog: Progetto, stanza: Stanza, lato: number, ingombri: Ingombro[]): NetteMuro {
  const spessoreMuroM = spessoreDi(prog, stanza.muri[lato]);
  const d0 = spessoreMuroM / 2;
  const mio = ingombri.filter((o) => o.stanzaId === stanza.id && o.lato === lato).sort((a, b) => a.priorita - b.priorita)[0];
  return {
    spessoreMuroM,
    lungM: lunghezza(trattoFacciaM(prog, stanza, lato, d0, Infinity, ingombri)),
    internaM: mio ? lunghezza(trattoFacciaM(prog, stanza, lato, d0 + mio.spessoreM, mio.priorita, ingombri)) : lunghezza(trattoFacciaM(prog, stanza, lato, d0, Infinity, ingombri)),
  };
}

/**
 * Area netta del pavimento/soffitto di una stanza: l'area racchiusa dalle facce finite
 * (facce interne dei muri, spostate dello spessore degli ingombri presenti).
 * Con più ingombri sullo stesso muro si usa il più spesso.
 */
export function areaNettaM2(prog: Progetto, stanza: Stanza, ingombri: Ingombro[]): { areaM2: number; perimetroM: number; poligono: Punto[] } | null {
  const w = puntiMondo(stanza);
  const n = w.length;
  if (n < 3) return null;
  const sgn = segnoGiro(w);
  const retta = (i: number): Retta => {
    const a = w[i];
    const b = w[(i + 1) % n];
    const ln = distanza(a, b) || 1;
    const ux = (b.x - a.x) / ln;
    const uy = (b.y - a.y) / ln;
    const nn = interno(ux, uy, sgn);
    const sc = spostamento(prog, stanza, i, w, sgn);
    const sp = Math.max(0, ...ingombri.filter((o) => o.stanzaId === stanza.id && o.lato === i).map((o) => o.spessoreM));
    const d = spessoreDi(prog, stanza.muri[i]) / 2 + sp;
    return { x: a.x + sc.x + nn.x * d, y: a.y + sc.y + nn.y * d, ux, uy };
  };
  const poligono: Punto[] = [];
  for (let i = 0; i < n; i++) poligono.push(incrocio(retta((i + n - 1) % n), retta(i), w[i]));
  let a2 = 0;
  let per = 0;
  poligono.forEach((p, i) => {
    const q = poligono[(i + 1) % n];
    a2 += p.x * q.y - q.x * p.y;
    per += distanza(p, q);
  });
  return { areaM2: Math.abs(a2) / 2, perimetroM: per, poligono };
}
