// Più piani: ogni stanza e muretto sta in un piano; l'editor mostra e modifica un piano alla volta.
// Logica pura, nessun React.

import { nuovoId, type Linea, type Piano, type Progetto, type Stanza } from "./progetto";

export const PIANO_BASE: Piano = { id: "piano-0", nome: "Piano terra" };

export const elencoPiani = (p: Progetto): Piano[] => (p.piani && p.piani.length ? p.piani : [PIANO_BASE]);

// Id del piano di una stanza o di un muretto (senza piano, o con un piano che non esiste più: il primo)
export function pianoDi(p: Progetto, x: { piano?: string }): string {
  const el = elencoPiani(p);
  return x.piano && el.some((q) => q.id === x.piano) ? x.piano : el[0].id;
}

// Il progetto com'è visto da un piano: solo le sue stanze e i suoi muretti
export function vistaPiano(p: Progetto, pianoId: string): Progetto {
  const linee = (p.linee ?? []).filter((l) => pianoDi(p, l) === pianoId);
  const { linee: _l, ...resto } = p;
  void _l;
  const stanze = p.stanze.filter((s) => pianoDi(p, s) === pianoId);
  const usati = new Set(stanze.flatMap((s) => s.muri));
  return {
    ...resto,
    stanze,
    muri: p.muri.filter((m) => usati.has(m.id)),
    corrente: stanze.some((s) => s.id === p.corrente) ? p.corrente : (stanze[0]?.id ?? null),
    ...(linee.length ? { linee } : {}),
  };
}

// Rimette nel progetto intero ciò che è stato fatto su un solo piano: gli altri piani non si toccano
export function riunisciPiano(intero: Progetto, modificato: Progetto, pianoId: string): Progetto {
  const altreStanze = intero.stanze.filter((s) => pianoDi(intero, s) !== pianoId);
  const altreLinee = (intero.linee ?? []).filter((l) => pianoDi(intero, l) !== pianoId);
  const usatiAltri = new Set(altreStanze.flatMap((s) => s.muri));
  const nuoveStanze: Stanza[] = modificato.stanze.map((s) => ({ ...s, piano: pianoId }));
  const nuoveLinee: Linea[] = (modificato.linee ?? []).map((l) => ({ ...l, piano: pianoId }));
  const muriAltri = intero.muri.filter((m) => usatiAltri.has(m.id));
  const idNuovi = new Set(modificato.muri.map((m) => m.id));
  const linee = [...altreLinee, ...nuoveLinee];
  const { linee: _l, ...resto } = modificato;
  void _l;
  return {
    ...resto,
    ...(intero.piani ? { piani: intero.piani } : {}),
    stanze: [...altreStanze, ...nuoveStanze],
    muri: [...muriAltri.filter((m) => !idNuovi.has(m.id)), ...modificato.muri],
    ...(linee.length ? { linee } : {}),
  };
}

// Cambiando l'elenco, chi non aveva un piano lo tiene esplicito (altrimenti seguirebbe il "primo" che può cambiare)
function conPiani(p: Progetto, piani: Piano[]): Progetto {
  const primo = elencoPiani(p)[0].id;
  const linee = p.linee?.map((l) => ({ ...l, piano: pianoDi(p, l) || primo }));
  return { ...p, piani, stanze: p.stanze.map((s) => ({ ...s, piano: pianoDi(p, s) })), ...(linee ? { linee } : {}) };
}

// Aggiunge un piano sopra quello indicato (vuoto, oppure con una copia dei muri e delle stanze di quel piano)
export function aggiungiPiano(p: Progetto, sopraA: string, copia: boolean): { prog: Progetto; id: string } {
  const el = elencoPiani(p);
  const i = Math.max(el.findIndex((q) => q.id === sopraA), 0);
  const id = nuovoId();
  const nome = `Piano ${el.length}`;
  const piani = [...el.slice(0, i + 1), { id, nome }, ...el.slice(i + 1)];
  let prog = conPiani(p, piani);
  if (copia) {
    const stanze: Stanza[] = [];
    const muri = [...prog.muri];
    for (const s of p.stanze.filter((x) => pianoDi(p, x) === sopraA)) {
      const nuoviMuri = s.muri.map(() => nuovoId());
      s.muri.forEach((mid, k) => {
        const m = p.muri.find((x) => x.id === mid);
        muri.push({ id: nuoviMuri[k], spessore: m?.spessore ?? 0.1, ...(m?.allineamento ? { allineamento: m.allineamento } : {}) });
      });
      // la copia ha solo il perimetro: niente aperture, e non è bloccata
      stanze.push({ ...s, id: nuovoId(), piano: id, muri: nuoviMuri, aperture: [], bloccata: undefined, punti: s.punti.map((q) => ({ ...q })), originali: s.originali.map((q) => ({ ...q })), stati: [...s.stati], dubbi: [...s.dubbi] });
    }
    const linee = [...(p.linee ?? []), ...(p.linee ?? []).filter((l) => pianoDi(p, l) === sopraA).map((l) => ({ ...l, id: nuovoId(), a: { ...l.a }, b: { ...l.b }, piano: id, bloccata: undefined }))];
    prog = { ...prog, stanze: [...prog.stanze, ...stanze], muri, ...(linee.length ? { linee } : {}) };
  }
  return { prog, id };
}

export function rinominaPiano(p: Progetto, id: string, nome: string): Progetto {
  return conPiani(p, elencoPiani(p).map((q) => (q.id === id ? { ...q, nome } : q)));
}

// Sposta il piano di un posto verso l'alto (+1) o il basso (-1) nell'elenco
export function spostaPiano(p: Progetto, id: string, verso: 1 | -1): Progetto {
  const el = [...elencoPiani(p)];
  const i = el.findIndex((q) => q.id === id);
  const j = i + verso;
  if (i < 0 || j < 0 || j >= el.length) return p;
  [el[i], el[j]] = [el[j], el[i]];
  return conPiani(p, el);
}

// Un piano si elimina solo se è vuoto e non è l'unico
export function eliminaPiano(p: Progetto, id: string): Progetto {
  const el = elencoPiani(p);
  if (el.length <= 1) return p;
  if (p.stanze.some((s) => pianoDi(p, s) === id) || (p.linee ?? []).some((l) => pianoDi(p, l) === id)) return p;
  return conPiani(p, el.filter((q) => q.id !== id));
}
