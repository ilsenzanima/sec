// Operazioni dell'editor a schermo intero (logica pura, nessun React): forme di partenza, duplica, elimina angolo,
// lunghezza di un lato, porte e finestre. Ogni funzione restituisce un NUOVO progetto (serve ad annulla/ripeti).
// Non cambia il formato dei dati: usa gli stessi campi di sempre (stanze, muri, aperture).

import { distanza, type Apertura, type Punto, type TipoApertura } from "./geometria";
import { aMondo, daMondo, proiettaSuSegmento } from "./aggancio";
import { chiudiTraccia, type PassoTraccia } from "./traccia";
import {
  aggiungiStanza,
  cambiaPuntiProg,
  creaStanza,
  dividiLatoProg,
  normalizzaMuri,
  nuovoId,
  SPESSORE_MURO,
  puntiMondo,
  muroCopia,
  type Linea,
  type Progetto,
  type Stanza,
  puntoBloccato,
} from "./progetto";

// ---- Forme di partenza (metri; il primo lato è orizzontale) ----

export type Forma = { id: string; nome: string; punti: Punto[] };

const P = (x: number, y: number): Punto => ({ x, y });

export const FORME: Forma[] = [
  { id: "rettangolo", nome: "Rettangolo", punti: [P(0, 0), P(4, 0), P(4, 3), P(0, 3)] },
  { id: "quadrato", nome: "Quadrato", punti: [P(0, 0), P(3, 0), P(3, 3), P(0, 3)] },
  { id: "corridoio", nome: "Corridoio", punti: [P(0, 0), P(4, 0), P(4, 1.2), P(0, 1.2)] },
  { id: "elle", nome: "A L", punti: [P(0, 0), P(4, 0), P(4, 1.8), P(2, 1.8), P(2, 4), P(0, 4)] },
  { id: "u", nome: "A U", punti: [P(0, 0), P(1.5, 0), P(1.5, 2.5), P(3, 2.5), P(3, 0), P(4.5, 0), P(4.5, 4), P(0, 4)] },
  { id: "t", nome: "A T", punti: [P(0, 0), P(5, 0), P(5, 1.5), P(3.25, 1.5), P(3.25, 4), P(1.75, 4), P(1.75, 1.5), P(0, 1.5)] },
  { id: "trapezio", nome: "Trapezio", punti: [P(0.8, 0), P(3.2, 0), P(4, 3), P(0, 3)] },
];

const segnoGiro = (w: Punto[]) => {
  let a = 0;
  w.forEach((p, i) => {
    const q = w[(i + 1) % w.length];
    a += p.x * q.y - q.x * p.y;
  });
  return a >= 0 ? 1 : -1;
};

const limiti = (w: Punto[]) => ({
  x0: Math.min(...w.map((p) => p.x)),
  x1: Math.max(...w.map((p) => p.x)),
  y0: Math.min(...w.map((p) => p.y)),
  y1: Math.max(...w.map((p) => p.y)),
});

// Mette una stanza GIA presente nel progetto (con il primo lato libero) accanto a un muro di un'altra stanza:
// il suo primo lato viene centrato sul muro, dall'altra parte, e i due lati diventano un muro unico.
export function posizionaAccanto(prog: Progetto, nuovaId: string, attacca: { stanza: string; lato: number }): Progetto | null {
  const nuova = prog.stanze.find((r) => r.id === nuovaId);
  const base = prog.stanze.find((r) => r.id === attacca.stanza && r.id !== nuovaId);
  if (!nuova || !base || !base.punti[attacca.lato] || nuova.punti.length < 3) return null;
  const w = puntiMondo(base);
  const a = w[attacca.lato];
  const b = w[(attacca.lato + 1) % w.length];
  const L = distanza(a, b);
  if (!(L > 0.05)) return null;
  // Quale lato della nuova stanza va sul muro: il primo, a meno che un altro non abbia una lunghezza molto più vicina
  // a quella del muro (stanza rilevata con la fotocamera: l'utente di solito parte da un muro qualsiasi)
  const n = nuova.punti.length;
  const lung = (j: number) => distanza(nuova.punti[j], nuova.punti[(j + 1) % n]);
  let j = 0;
  if (Math.abs(lung(0) - L) > 0.05) {
    for (let k = 1; k < n; k++) if (Math.abs(lung(k) - L) < Math.abs(lung(j) - L) - 0.05) j = k;
  }
  const P0 = nuova.punti[j];
  const P1 = nuova.punti[(j + 1) % n];

  // le stanze vicine si percorrono in versi opposti sul muro in comune: per una stanza che gira "in senso orario"
  // l'interno resta a destra del cammino; se la nuova gira al contrario si parte dall'altro estremo
  let [da, verso] = segnoGiro(w) > 0 ? [b, a] : [a, b];
  if (segnoGiro(nuova.punti) < 0) [da, verso] = [verso, da];
  const u = { x: (verso.x - da.x) / L, y: (verso.y - da.y) / L };
  const sfasa = (L - lung(j)) / 2;
  const inizio = { x: da.x + u.x * sfasa, y: da.y + u.y * sfasa };
  // la rotazione porta la direzione locale del lato (P0 → P1) sulla direzione del muro; poi P0 va sul punto di partenza
  const rotazione = Math.atan2(u.y, u.x) - Math.atan2(P1.y - P0.y, P1.x - P0.x);
  const r0 = aMondo({ origine: { x: 0, y: 0 }, rotazione }, P0);
  const origine = { x: inizio.x - r0.x, y: inizio.y - r0.y };
  return normalizzaMuri({ ...prog, stanze: prog.stanze.map((x) => (x.id === nuovaId ? { ...x, origine, rotazione } : x)), corrente: nuovaId });
}

// Aggiunge una stanza con la forma scelta.
// - Con un muro scelto ("attaccaA"): la stanza nasce ACCANTO a quel muro, dall'altra parte, con il primo lato
//   centrato sul muro: i due lati coincidono e diventano un muro condiviso (le porte sul muro si vedono da entrambe).
// - Altrimenti: con il centro nel punto "centro" (mondo, metri); se lì c'è già una stanza va a destra di tutte.
export function aggiungiForma(p: Progetto, forma: Forma, centro: Punto, attaccaA?: { stanza: string; lato: number }): Progetto {
  const nome = `${forma.nome} ${p.stanze.length + 1}`;
  const s = creaStanza(nome, forma.punti, "editor");
  const prog = aggiungiStanza(p, s);
  const nuova = prog.stanze[prog.stanze.length - 1];
  const imposta = (r: Partial<Stanza>): Progetto => ({ ...prog, stanze: prog.stanze.map((x) => (x.id === nuova.id ? { ...x, ...r } : x)) });

  if (attaccaA) {
    const accanto = posizionaAccanto(prog, nuova.id, attaccaA);
    if (accanto) return accanto;
  }

  const loc = nuova.punti;
  const c = { x: loc.reduce((t, q) => t + q.x, 0) / loc.length, y: loc.reduce((t, q) => t + q.y, 0) / loc.length };
  const origine = { x: Math.round((centro.x - c.x) * 20) / 20, y: Math.round((centro.y - c.y) * 20) / 20 };
  // se si sovrappone a una stanza esistente, resta dove aggiungiStanza l'aveva messa (a destra di tutte)
  const m = limiti(loc.map((q) => aMondo({ origine, rotazione: nuova.rotazione }, q)));
  const sopra = p.stanze.some((r) => {
    const l = limiti(puntiMondo(r));
    return m.x0 < l.x1 + 0.05 && m.x1 > l.x0 - 0.05 && m.y0 < l.y1 + 0.05 && m.y1 > l.y0 - 0.05;
  });
  return sopra ? prog : imposta({ origine });
}

// ---- Stanza: duplica ed elimina ----

export function duplicaStanza(p: Progetto, stanzaId: string): Progetto {
  const s = p.stanze.find((x) => x.id === stanzaId);
  if (!s) return p;
  const muri = s.muri.map(() => nuovoId());
  const copia: Stanza = {
    ...s,
    id: nuovoId(),
    nome: `${s.nome.trim() || "Stanza"} (copia)`,
    punti: s.punti.map((q) => ({ ...q })),
    originali: s.originali.map((q) => ({ ...q })),
    stati: [...s.stati],
    aperture: s.aperture.map((a) => ({ ...a })),
    dubbi: [...s.dubbi],
    origine: { x: s.origine.x + 0.5, y: s.origine.y + 0.5 },
    muri,
    bloccata: undefined, // la copia si può spostare
  };
  return {
    ...p,
    stanze: [...p.stanze, copia],
    muri: [...p.muri, ...muri.map((id, i) => muroCopia(p, s.muri[i], id))],
    corrente: copia.id,
  };
}

export function eliminaStanza(p: Progetto, stanzaId: string): Progetto {
  const stanze = p.stanze.filter((x) => x.id !== stanzaId);
  if (stanze.length === p.stanze.length) return p;
  return normalizzaMuri({ ...p, stanze, corrente: p.corrente === stanzaId ? (stanze[0]?.id ?? null) : p.corrente });
}

// ---- Angolo: elimina (i due lati vicini diventano un lato solo) ----

export function eliminaAngolo(p: Progetto, stanzaId: string, i: number): Progetto {
  { const s0 = p.stanze.find((x) => x.id === stanzaId); if (s0 && puntoBloccato(s0, i)) return p; } // lati verificati: non si toccano
  const s = p.stanze.find((x) => x.id === stanzaId);
  if (!s || s.punti.length <= 3 || !s.punti[i]) return p;
  const n = s.punti.length;
  const prima = (i - 1 + n) % n; // lato che finisce nell'angolo; il lato i parte da lì
  const np = (k: number) => (k < i ? k : k - 1); // nuovo indice di un vecchio angolo/lato
  const lungPrima = distanza(s.punti[prima], s.punti[i]);
  const lungDopo = distanza(s.punti[i], s.punti[(i + 1) % n]);

  const punti = s.punti.filter((_, j) => j !== i).map((q) => ({ ...q }));
  const m = punti.length;
  const stati = new Array(m);
  const muri = new Array<string>(m);
  for (let k = 0; k < n; k++) {
    if (k === i) continue;
    stati[np(k)] = k === prima ? "abbozzata" : s.stati[k];
    muri[np(k)] = s.muri[k];
  }
  const fusione = np(prima);
  const lungNuova = distanza(punti[fusione], punti[(fusione + 1) % m]);
  const fattore = lungPrima + lungDopo > 0 ? lungNuova / (lungPrima + lungDopo) : 1;

  const aperture: Apertura[] = s.aperture.map((a) => {
    let lato = np(a.lato);
    let posizione = a.posizione;
    if (a.lato === i) {
      lato = fusione;
      posizione = a.posizione + lungPrima;
    }
    if (lato === fusione) posizione *= fattore;
    const lun = distanza(punti[lato], punti[(lato + 1) % m]);
    const larghezza = Math.min(a.larghezza, lun);
    return { ...a, lato, posizione: Math.min(Math.max(posizione, 0), Math.max(lun - larghezza, 0)), larghezza };
  });

  const nuova: Stanza = {
    ...s,
    punti,
    originali: punti.map((q) => ({ ...q })),
    stati,
    muri,
    aperture,
    dubbi: s.dubbi.filter((d) => d !== i).map(np),
    ...(s.altezzeAngoli && s.altezzeAngoli.length === n ? { altezzeAngoli: s.altezzeAngoli.filter((_, j) => j !== i) } : {}),
  };
  return normalizzaMuri({ ...p, stanze: p.stanze.map((r) => (r.id === stanzaId ? nuova : r)) });
}

// ---- Lato: lunghezza scritta a mano (si sposta l'angolo finale, i muri condivisi lo seguono) ----

export function impostaLunghezzaLato(p: Progetto, stanzaId: string, lato: number, lunghezza: number): Progetto {
  const s = p.stanze.find((x) => x.id === stanzaId);
  if (!s || !s.punti[lato] || !(lunghezza > 0.01) || lunghezza > 100) return p;
  const n = s.punti.length;
  const a = s.punti[lato];
  const b = s.punti[(lato + 1) % n];
  const l0 = distanza(a, b);
  if (Math.abs(l0 - lunghezza) < 1e-6) return p;
  const u = l0 > 0 ? { x: (b.x - a.x) / l0, y: (b.y - a.y) / l0 } : { x: 1, y: 0 };
  const punti = s.punti.map((q, j) => (j === (lato + 1) % n ? { x: a.x + u.x * lunghezza, y: a.y + u.y * lunghezza } : q));
  return cambiaPuntiProg(p, stanzaId, punti, [lato], [(lato + 1) % n]);
}

// ---- Porte e finestre ----

export const LARGHEZZA_APERTURA: Record<TipoApertura, number> = { porta: 0.8, finestra: 1, passaggio: 1, riferimento: 0 };

// Misure predefinite (m): porta 80x210, finestra 100x100 con davanzale a 100 cm da terra
export const MISURE_PREDEFINITE: Record<TipoApertura, { larghezza: number; altezza?: number; davanzale?: number }> = {
  porta: { larghezza: 0.8, altezza: 2.1 },
  finestra: { larghezza: 1, altezza: 1, davanzale: 1 },
  passaggio: { larghezza: 1, altezza: 2.1 },
  riferimento: { larghezza: 0 },
};

// Mette una porta/finestra sul lato, con il centro a "t" metri dall'inizio del lato
export function aggiungiApertura(p: Progetto, stanzaId: string, lato: number, tipo: TipoApertura, t: number): Progetto {
  const s = p.stanze.find((x) => x.id === stanzaId);
  if (!s || !s.punti[lato]) return p;
  const lun = distanza(s.punti[lato], s.punti[(lato + 1) % s.punti.length]);
  if (!(lun > 0.1)) return p;
  const larghezza = Math.min(LARGHEZZA_APERTURA[tipo], lun);
  const posizione = Math.min(Math.max(t - larghezza / 2, 0), lun - larghezza);
  const id = s.aperture.reduce((m, a) => Math.max(m, a.id), 0) + 1;
  const mis = MISURE_PREDEFINITE[tipo];
  const nuova: Apertura = { id, lato, tipo, posizione, larghezza, ...(mis.altezza ? { altezza: mis.altezza } : {}), ...(mis.davanzale ? { davanzale: mis.davanzale } : {}) };
  return { ...p, stanze: p.stanze.map((r) => (r.id === stanzaId ? { ...r, aperture: [...r.aperture, nuova] } : r)) };
}

export function eliminaApertura(p: Progetto, stanzaId: string, id: number): Progetto {
  return { ...p, stanze: p.stanze.map((r) => (r.id === stanzaId ? { ...r, aperture: r.aperture.filter((a) => a.id !== id) } : r)) };
}

export function modificaApertura(p: Progetto, stanzaId: string, id: number, cambia: (a: Apertura, lunghezzaLato: number) => Apertura): Progetto {
  return {
    ...p,
    stanze: p.stanze.map((r) => {
      if (r.id !== stanzaId) return r;
      return {
        ...r,
        aperture: r.aperture.map((a) => {
          if (a.id !== id) return a;
          const lun = distanza(r.punti[a.lato], r.punti[(a.lato + 1) % r.punti.length]);
          return cambia(a, lun);
        }),
      };
    }),
  };
}

// Lato più vicino a un punto del mondo (per mettere una porta toccando un muro): indice del lato e metri dall'inizio
export function latoVicinoMondo(s: Stanza, w: Punto): { lato: number; t: number; distanza: number } {
  const loc = daMondo(s, w);
  let migliore = { lato: 0, t: 0, distanza: Infinity };
  s.punti.forEach((a, i) => {
    const r = proiettaSuSegmento(loc, a, s.punti[(i + 1) % s.punti.length]);
    if (r.distanza < migliore.distanza) migliore = { lato: i, t: r.t, distanza: r.distanza };
  });
  return migliore;
}

// Le aperture degli ALTRI muri condivisi con questa stanza, riportate sui lati di questa stanza (id negativo = solo da vedere).
// Così una porta messa su un muro in comune si vede anche dalla stanza accanto.
export function apertureDaVicini(p: Progetto, stanzaId: string): Apertura[] {
  const s = p.stanze.find((x) => x.id === stanzaId);
  if (!s) return [];
  const mia = puntiMondo(s);
  const out: Apertura[] = [];
  let k = 0;
  s.muri.forEach((idMuro, i) => {
    for (const r of p.stanze) {
      if (r.id === s.id) continue;
      const rw = puntiMondo(r);
      r.muri.forEach((m, j) => {
        if (m !== idMuro) return;
        const a0 = mia[i];
        const stessoVerso = distanza(a0, rw[j]) <= distanza(a0, rw[(j + 1) % rw.length]);
        const lun = distanza(r.punti[j], r.punti[(j + 1) % r.punti.length]);
        for (const a of r.aperture) {
          if (a.lato !== j) continue;
          out.push({ ...a, id: -(++k), lato: i, posizione: stessoVerso ? a.posizione : Math.max(lun - a.posizione - a.larghezza, 0) });
        }
      });
    }
  });
  return out;
}

// ---- Geometria per toccare il disegno ----

export function dentroPoligono(pt: Punto, poly: Punto[]): boolean {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) dentro = !dentro;
  }
  return dentro;
}

export function distanzaDaSegmento(pt: Punto, a: Punto, b: Punto): number {
  return proiettaSuSegmento(pt, a, b).distanza;
}

export { puntiMondo, aMondo };

// ---- Punti mancanti: nuovo giro AR su un solo muro ----

// Un nuovo giro AR parte da un'origine diversa: i punti nuovi vanno riallineati su due angoli già noti.
// Il primo punto del giro = angolo "lato" della stanza, l'ultimo = angolo "lato+1"; i punti in mezzo sono quelli
// mancanti e vengono inseriti sul muro (rotazione, spostamento e piccola scala per far combaciare i due angoli).
export function inserisciPuntiSuLato(p: Progetto, stanzaId: string, lato: number, ar: Punto[]): { prog: Progetto } | { errore: string } {
  const s = p.stanze.find((r) => r.id === stanzaId);
  if (!s || !s.punti[lato]) return { errore: "Muro non trovato." };
  if (ar.length < 3) return { errore: "Servono almeno 3 punti: l'angolo di partenza, i punti mancanti e l'angolo di arrivo." };
  const n = s.punti.length;
  const A = s.punti[lato];
  const B = s.punti[(lato + 1) % n];
  const a0 = ar[0];
  const a1 = ar[ar.length - 1];
  const dNoto = distanza(A, B);
  const dAr = distanza(a0, a1);
  if (!(dAr > 0.05) || !(dNoto > 0.05)) return { errore: "Il primo e l'ultimo punto sono troppo vicini: parti da un angolo e finisci sull'angolo dopo." };
  if (Math.abs(dAr - dNoto) > Math.max(0.15, dNoto * 0.15)) {
    return { errore: `Il primo e l'ultimo punto distano ${dAr.toFixed(2)} m ma il muro è lungo ${dNoto.toFixed(2)} m: devono essere i due angoli del muro.` };
  }
  // trasformazione: a0 → A, direzione a0→a1 → direzione A→B, scala dNoto/dAr
  const ang = Math.atan2(B.y - A.y, B.x - A.x) - Math.atan2(a1.y - a0.y, a1.x - a0.x);
  const sc = dNoto / dAr;
  const c = Math.cos(ang) * sc;
  const si = Math.sin(ang) * sc;
  const nuovi = ar.slice(1, -1).map((q) => ({ x: A.x + (q.x - a0.x) * c - (q.y - a0.y) * si, y: A.y + (q.x - a0.x) * si + (q.y - a0.y) * c }));

  let prog = p;
  nuovi.forEach((q, k) => {
    const st = prog.stanze.find((r) => r.id === stanzaId)!;
    const i = lato + k; // il lato che si divide: da punto i a punto i+1
    const nn = st.punti.length;
    const lung = distanza(st.punti[i], st.punti[(i + 1) % nn]);
    prog = dividiLatoProg(prog, stanzaId, i, Math.min(Math.max(lung / 2, 0.001), Math.max(lung - 0.001, 0.001)));
    prog = {
      ...prog,
      stanze: prog.stanze.map((r) => {
        if (r.id !== stanzaId) return r;
        const punti = r.punti.map((x, j) => (j === i + 1 ? { x: q.x, y: q.y } : x));
        return { ...r, punti, originali: punti.map((x) => ({ ...x })) };
      }),
    };
  });
  return { prog: normalizzaMuri(prog) };
}

// ---- Tracciamento continuo a mano ----

// Crea la stanza dal percorso scritto a mano; la partenza sta sul punto indicato
export function aggiungiTraccia(p: Progetto, passi: PassoTraccia[], partenza: Punto): { prog: Progetto; avviso?: string } | { errore: string } {
  const r = chiudiTraccia(passi);
  if (r.errore) return { errore: r.errore };
  const forma: Forma = { id: "traccia", nome: "Stanza", punti: r.punti };
  let prog = aggiungiFormaInPunto(p, forma, partenza);
  const nuova = prog.stanze[prog.stanze.length - 1];
  if (!nuova || prog.stanze.length !== p.stanze.length + 1) return { errore: "Non riesco a creare la stanza: controlla le misure." };
  if (r.aperture.length) {
    prog = { ...prog, stanze: prog.stanze.map((x) => (x.id === nuova.id ? { ...x, aperture: r.aperture, metodo: "tracciato a mano" } : x)) };
  }
  return { prog, ...(r.avviso ? { avviso: r.avviso } : {}) };
}

// ---- Linee singole (muretti) ----

export const linee = (p: Progetto): Linea[] => p.linee ?? [];

// Nuovo muretto orizzontale di 2 m con il centro in "centro" (mondo, metri)
export function aggiungiLinea(p: Progetto, centro: Punto): { prog: Progetto; id: string } {
  const id = nuovoId();
  const c = { x: Math.round(centro.x * 20) / 20, y: Math.round(centro.y * 20) / 20 };
  const nuova: Linea = { id, a: { x: c.x - 1, y: c.y }, b: { x: c.x + 1, y: c.y }, spessore: SPESSORE_MURO };
  return { prog: { ...p, linee: [...linee(p), nuova] }, id };
}

export function modificaLinea(p: Progetto, id: string, cambia: Partial<Pick<Linea, "a" | "b" | "spessore" | "bloccata">>): Progetto {
  return { ...p, linee: linee(p).map((l) => (l.id === id ? { ...l, ...cambia } : l)) };
}

// Copia di un muretto, spostata di 50 cm in orizzontale e verticale (non bloccata)
export function clonaLinea(p: Progetto, id: string): { prog: Progetto; id: string } {
  const l = linee(p).find((x) => x.id === id);
  if (!l) return { prog: p, id };
  const nid = nuovoId();
  const copia: Linea = { id: nid, a: { x: l.a.x + 0.5, y: l.a.y + 0.5 }, b: { x: l.b.x + 0.5, y: l.b.y + 0.5 }, spessore: l.spessore };
  return { prog: { ...p, linee: [...linee(p), copia] }, id: nid };
}

// Clona un muro di una stanza come muretto libero: stessa lunghezza e spessore, spostato di 50 cm verso l'interno
export function clonaMuroComeMuretto(p: Progetto, stanzaId: string, lato: number): { prog: Progetto; id: string } | null {
  const s = p.stanze.find((r) => r.id === stanzaId);
  if (!s || !s.punti[lato]) return null;
  const w = puntiMondo(s);
  const a = w[lato];
  const b = w[(lato + 1) % w.length];
  const L = distanza(a, b);
  if (!(L > 0)) return null;
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  let n = { x: -u.y, y: u.x };
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if (!dentroPoligono({ x: mid.x + n.x * 0.05, y: mid.y + n.y * 0.05 }, w)) n = { x: -n.x, y: -n.y };
  const sp = Math.min(0.5, L > 1 ? 0.5 : 0.2);
  const spessore = p.muri.find((m) => m.id === s.muri[lato])?.spessore ?? SPESSORE_MURO;
  const nid = nuovoId();
  const nuova: Linea = { id: nid, a: { x: a.x + n.x * sp, y: a.y + n.y * sp }, b: { x: b.x + n.x * sp, y: b.y + n.y * sp }, spessore };
  return { prog: { ...p, linee: [...linee(p), nuova] }, id: nid };
}

export function eliminaLinea(p: Progetto, id: string): Progetto {
  const resto = linee(p).filter((l) => l.id !== id);
  const { linee: _vecchie, ...senza } = p;
  void _vecchie;
  return resto.length ? { ...senza, linee: resto } : senza;
}

// Lunghezza scritta a mano: si sposta l'estremo B lungo la linea
export function impostaLunghezzaLinea(p: Progetto, id: string, lunghezza: number): Progetto {
  const l = linee(p).find((x) => x.id === id);
  if (!l || !(lunghezza > 0.01) || lunghezza > 100) return p;
  const L = distanza(l.a, l.b);
  const u = L > 0 ? { x: (l.b.x - l.a.x) / L, y: (l.b.y - l.a.y) / L } : { x: 1, y: 0 };
  return modificaLinea(p, id, { b: { x: l.a.x + u.x * lunghezza, y: l.a.y + u.y * lunghezza } });
}

// ---- Da un punto di riferimento: nuova stanza o nuovo muretto ----

// Stanza nuova con il PRIMO angolo della forma nel punto (mondo, metri): la forma si estende verso destra e in basso
export function aggiungiFormaInPunto(p: Progetto, forma: Forma, punto: Punto): Progetto {
  const prog = aggiungiForma(p, forma, punto);
  const nuova = prog.stanze[prog.stanze.length - 1];
  if (!nuova || prog.stanze.length !== p.stanze.length + 1) return p;
  const r0 = aMondo({ origine: { x: 0, y: 0 }, rotazione: nuova.rotazione }, nuova.punti[0]);
  const origine = { x: punto.x - r0.x, y: punto.y - r0.y };
  return normalizzaMuri({ ...prog, stanze: prog.stanze.map((x) => (x.id === nuova.id ? { ...x, origine } : x)), corrente: nuova.id });
}

// Muretto che parte dal punto e va nella direzione "dir" (vettore unitario) per "lunghezza" metri
export function aggiungiLineaDaPunto(p: Progetto, punto: Punto, dir: Punto, lunghezza = 2): { prog: Progetto; id: string } {
  const id = nuovoId();
  const nuova: Linea = { id, a: { x: punto.x, y: punto.y }, b: { x: punto.x + dir.x * lunghezza, y: punto.y + dir.y * lunghezza }, spessore: SPESSORE_MURO };
  return { prog: { ...p, linee: [...linee(p), nuova] }, id };
}
