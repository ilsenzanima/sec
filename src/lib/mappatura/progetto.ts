// Progetto di rilievo: più stanze, ognuna con misure "abbozzate" o "verificate".
// Logica pura (nessun React, nessun browser) e salvabile in JSON. Misure in METRI.

import { area, distanza, perimetro, type Apertura, type Punto } from "./geometria";
import { aMondo, daMondo, latoPiuVicino, RAGGIO_AGGANCIO, TOLLERANZA_COINCIDENZA } from "./aggancio";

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
  // Posizione nella pianta d'insieme (versione 2): mondo = origine + ruota(punti, rotazione)
  origine: Punto;
  rotazione: number; // radianti
  // Un muro per ogni lato (stesso indice di "stati"). Due lati con lo stesso id sono lo STESSO muro condiviso.
  muri: string[];
  // Altezza delle pareti (m): una per tutta la stanza, oppure una per angolo (soffitto inclinato; stesso indice di "punti")
  altezza?: number;
  altezzeAngoli?: number[];
  // Bloccata: non si sposta, non si ruota e i suoi angoli e muri non si trascinano (per non muoverla per sbaglio)
  bloccata?: boolean;
  piano?: string; // id del piano (assente = primo piano dell'elenco)
};

// Un muro con il suo spessore (metri). I muri stanno nel progetto, i lati delle stanze li richiamano per id.
// "allineamento": dove sta lo spessore rispetto alla linea dei punti: centrato (predefinito), tutto verso l'interno o tutto verso
// l'esterno della PRIMA stanza che usa il muro (solo disegno: aree e materiali non cambiano).
export type AllineamentoMuro = "centro" | "interno" | "esterno";
export type Muro = { id: string; spessore: number; allineamento?: AllineamentoMuro; bloccato?: boolean };

// Linea singola (muretto): un solo muro libero, non chiude una stanza. Coordinate del mondo (metri).
export type Linea = { id: string; a: Punto; b: Punto; spessore: number; bloccata?: boolean; piano?: string };

// Piano dell'edificio: l'ordine nell'elenco è dal basso verso l'alto. Stanze e muretti senza "piano" stanno nel primo.
export type Piano = { id: string; nome: string };

export const VERSIONE_PROGETTO = 2;
export const SPESSORE_MURO = 0.1; // m, predefinito (tramezzo)

export type Progetto = {
  // 1 = fino alla fase 1 (solo stanze, senza posizione); 2 = con pianta d'insieme e muri condivisi.
  // La lettura accetta entrambe e converte in 2 (la conversione sta nel JSON, non nel database).
  versione: 2;
  stanze: Stanza[];
  muri: Muro[];
  corrente: string | null; // id della stanza aperta
  piani?: Piano[]; // assente = un solo piano
  linee?: Linea[]; // muretti (linee singole); assente nei progetti vecchi
};

export const CHIAVE_SALVATAGGIO = "strumenti-di-calcolo:rilievo:v1";

export function nuovoId(): string {
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function progettoVuoto(): Progetto {
  return { versione: 2, stanze: [], muri: [], corrente: null };
}

// Altezza delle pareti: 2,50 m di partenza per ogni stanza nuova (modificabile). Le stanze salvate senza altezza contano 2,50 m.
export const ALTEZZA_DEFAULT = 2.5;
export const altezzaBase = (s: Pick<Stanza, "altezza" | "altezzeAngoli" | "punti">): number => s.altezza ?? ALTEZZA_DEFAULT;

// Altezza in ogni angolo (stesso indice di "punti"): quella per angolo se c'è, altrimenti la stessa dappertutto
export function altezzeAngoliDi(s: Pick<Stanza, "altezza" | "altezzeAngoli" | "punti">): number[] {
  const n = s.punti.length;
  return s.altezzeAngoli && s.altezzeAngoli.length === n ? s.altezzeAngoli : Array.from({ length: n }, () => altezzaBase(s));
}

// Dà un'altezza a UN angolo (soffitto inclinato). Se alla fine tutte le altezze sono uguali torna a un'altezza sola.
export function impostaAltezzaAngolo(s: Stanza, i: number, h: number): Stanza {
  const angoli = altezzeAngoliDi(s).map((x, j) => (j === i ? h : x));
  const { altezza: _a, altezzeAngoli: _b, ...resto } = s;
  void _a;
  void _b;
  return angoli.every((x) => Math.abs(x - angoli[0]) < 1e-6) ? { ...resto, altezza: angoli[0] } : { ...resto, altezza: altezzaBase(s), altezzeAngoli: angoli };
}

// Crea una stanza dalla forma rilevata: all'inizio tutte le misure sono "abbozzate"
export function creaStanza(nome: string, punti: Punto[], metodo: string, dubbi: number[] = [], aperture: Apertura[] = []): Stanza {
  const copia = punti.map((p) => ({ x: p.x, y: p.y }));
  return {
    id: nuovoId(),
    nome,
    punti: copia,
    originali: copia.map((p) => ({ ...p })),
    stati: copia.map(() => "abbozzata" as StatoLato),
    aperture,
    dubbi,
    metodo,
    // posa e muri veri li assegna aggiungiStanza()
    origine: { x: 0, y: 0 },
    rotazione: rotazioneIniziale(copia),
    muri: [],
    altezza: ALTEZZA_DEFAULT,
  };
}

// Ruota la stanza in modo che il primo lato sia orizzontale (come nel disegno della singola stanza)
export function rotazioneIniziale(punti: Punto[]): number {
  return punti.length > 1 ? -Math.atan2(punti[1].y - punti[0].y, punti[1].x - punti[0].x) : 0;
}

export function puntiMondo(s: Stanza): Punto[] {
  return s.punti.map((p) => aMondo(s, p));
}

// Posiziona una stanza a destra di quelle già presenti (1 m di distanza), allineata in alto
function origineAccanto(esistenti: Stanza[], punti: Punto[], rotazione: number): Punto {
  const prova = punti.map((p) => aMondo({ origine: { x: 0, y: 0 }, rotazione }, p));
  const minX = Math.min(...prova.map((p) => p.x));
  const minY = Math.min(...prova.map((p) => p.y));
  if (esistenti.length === 0) return { x: -minX, y: -minY };
  const mondo = esistenti.flatMap(puntiMondo);
  return { x: Math.max(...mondo.map((p) => p.x)) + 1 - minX, y: Math.min(...mondo.map((p) => p.y)) - minY };
}

// Aggiunge una stanza appena creata al progetto: la mette accanto alle altre e le dà un muro per lato
export function aggiungiStanza(p: Progetto, s: Stanza): Progetto {
  const muri = s.punti.map(() => nuovoId());
  const nuova: Stanza = { ...s, origine: origineAccanto(p.stanze, s.punti, s.rotazione), muri };
  return {
    ...p,
    stanze: [...p.stanze, nuova],
    muri: [...p.muri, ...muri.map((id) => ({ id, spessore: SPESSORE_MURO }))],
    corrente: nuova.id,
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

// Divide il lato i con un nuovo angolo, a "d" metri dall'inizio (di default a metà): utile per le pareti curve
// (si approssimano a segmenti) e per i muri condivisi solo in parte.
// Le aperture seguono il lato in cui cadono; gli stati dei due lati tornano "abbozzati".
// Il primo lato resta lo stesso muro, il secondo ne riceve uno nuovo (stesso spessore: vedi dividiLatoProg).
export function dividiLato(s: Stanza, i: number, d?: number): Stanza {
  const n = s.punti.length;
  const a = s.punti[i];
  const b = s.punti[(i + 1) % n];
  const lung = distanza(a, b);
  const mezzo = d === undefined ? lung / 2 : d;
  const f = lung > 0 ? mezzo / lung : 0.5;
  const meta = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };

  const punti = [...s.punti.slice(0, i + 1), meta, ...s.punti.slice(i + 1)];
  const stati: StatoLato[] = [...s.stati.slice(0, i), "abbozzata", "abbozzata", ...s.stati.slice(i + 1)];
  const muri = [...s.muri.slice(0, i + 1), nuovoId(), ...s.muri.slice(i + 1)];
  const dubbi = s.dubbi.map((x) => (x > i ? x + 1 : x));

  const aperture = s.aperture.map((ap) => {
    if (ap.lato > i) return { ...ap, lato: ap.lato + 1 };
    if (ap.lato < i) return ap;
    const centro = ap.posizione + ap.larghezza / 2;
    if (centro < mezzo) {
      // resta sul primo tratto, ridotta se sporge oltre il punto di divisione
      return { ...ap, larghezza: ap.tipo === "riferimento" ? 0 : Math.max(0.05, Math.min(ap.larghezza, mezzo - ap.posizione)) };
    }
    const pos = Math.max(0, ap.posizione - mezzo);
    return { ...ap, lato: i + 1, posizione: pos, larghezza: ap.tipo === "riferimento" ? 0 : Math.min(ap.larghezza, Math.max(0.05, lung - mezzo - pos)) };
  });

  const h = s.altezzeAngoli && s.altezzeAngoli.length === n ? s.altezzeAngoli : undefined;
  const altezzeAngoli = h ? [...h.slice(0, i + 1), (h[i] + h[(i + 1) % n]) / 2, ...h.slice(i + 1)] : undefined;
  return { ...s, punti, stati, aperture, dubbi, muri, originali: punti.map((p) => ({ ...p })), ...(altezzeAngoli ? { altezzeAngoli } : {}) };
}

// ---- Muri e spessori ----

export function spessoreDi(p: Progetto, idMuro: string): number {
  return p.muri.find((m) => m.id === idMuro)?.spessore ?? SPESSORE_MURO;
}

// Nuovo muro con le stesse caratteristiche (spessore e allineamento) di un altro
export function muroCopia(p: Progetto, daId: string, nuovoIdMuro: string): Muro {
  const m = p.muri.find((x) => x.id === daId);
  return { id: nuovoIdMuro, spessore: m?.spessore ?? SPESSORE_MURO, ...(m?.allineamento ? { allineamento: m.allineamento } : {}), ...(m?.bloccato ? { bloccato: true } : {}) };
}

export function allineamentoDi(p: Progetto, idMuro: string): AllineamentoMuro {
  return p.muri.find((m) => m.id === idMuro)?.allineamento ?? "centro";
}

export function impostaAllineamento(p: Progetto, idMuro: string, allineamento: AllineamentoMuro): Progetto {
  const esiste = p.muri.some((m) => m.id === idMuro);
  const nuovo = allineamento === "centro" ? undefined : allineamento;
  const muri = esiste
    ? p.muri.map((m) => (m.id === idMuro ? { id: m.id, spessore: m.spessore, ...(nuovo ? { allineamento: nuovo } : {}) } : m))
    : [...p.muri, { id: idMuro, spessore: SPESSORE_MURO, ...(nuovo ? { allineamento: nuovo } : {}) }];
  return { ...p, muri };
}

// Cambia lo spessore di un muro (se è condiviso cambia per entrambe le stanze)
export function impostaSpessore(p: Progetto, idMuro: string, spessore: number): Progetto {
  if (!(spessore > 0) || spessore > 1) return p;
  const esiste = p.muri.some((m) => m.id === idMuro);
  return { ...p, muri: esiste ? p.muri.map((m) => (m.id === idMuro ? { ...m, spessore } : m)) : [...p.muri, { id: idMuro, spessore }] };
}

// Cambia lo spessore di TUTTO il muro della stanza scelta (il pezzo scelto e i pezzi in linea che si toccano).
// Nella stanza adiacente cambia solo il tratto in comune; il resto del suo muro tiene lo spessore.
export function impostaSpessoreMuroIntero(p: Progetto, idMuro: string, spessore: number, stanzaId?: string): Progetto {
  return muriInLinea(p, idMuro, stanzaId).reduce((q, id) => impostaSpessore(q, id, spessore), p);
}

// I muri (id) della stanza scelta che stanno sulla stessa linea di quello dato e si toccano uno dopo l'altro:
// è "il muro intero" quando è stato spezzato in più pezzi da angoli o da stanze vicine. Con "stanzaId" si guardano
// solo i lati di quella stanza (la stanza vicina cambia così solo nel tratto in comune, che ha lo stesso id).
export function muriInLinea(p: Progetto, idMuro: string, stanzaId?: string, tol: number = 0.005): string[] {
  type L = { id: string; a: Punto; b: Punto };
  const lati: L[] = [];
  for (const s of p.stanze) {
    if (stanzaId && s.id !== stanzaId) continue;
    const w = puntiMondo(s);
    w.forEach((a, i) => lati.push({ id: s.muri[i], a, b: w[(i + 1) % w.length] }));
  }
  const dentro = new Set<number>();
  lati.forEach((l, k) => l.id === idMuro && dentro.add(k));
  const lungo = (l: L) => distanza(l.a, l.b);
  const tocca = (x: Punto, y: L) => distanza(x, y.a) <= tol || distanza(x, y.b) <= tol;
  const inLinea = (u: L, v: L) => {
    const Lu = lungo(u);
    const Lv = lungo(v);
    if (Lu < 1e-6 || Lv < 1e-6) return false;
    const cross = ((u.b.x - u.a.x) * (v.b.y - v.a.y) - (u.b.y - u.a.y) * (v.b.x - v.a.x)) / (Lu * Lv);
    if (Math.abs(cross) > 0.01) return false; // più di ~0,6° di differenza
    const perp = Math.abs(((v.a.x - u.a.x) * (u.b.y - u.a.y) - (v.a.y - u.a.y) * (u.b.x - u.a.x)) / Lu);
    return perp <= tol * 2;
  };
  let cresciuto = true;
  while (cresciuto) {
    cresciuto = false;
    lati.forEach((v, k) => {
      if (dentro.has(k)) return;
      for (const j of dentro) {
        const u = lati[j];
        if ((tocca(v.a, u) || tocca(v.b, u)) && inLinea(u, v)) {
          dentro.add(k);
          cresciuto = true;
          return;
        }
      }
    });
  }
  return [...new Set([...dentro].map((k) => lati[k].id))];
}

// La stanza con cui il lato i della stanza è condiviso (null se il muro è solo suo)
export function stanzaCondivisa(p: Progetto, stanzaId: string, lato: number): Stanza | null {
  const s = p.stanze.find((x) => x.id === stanzaId);
  const id = s?.muri[lato];
  if (!s || !id) return null;
  return p.stanze.find((x) => x.id !== stanzaId && x.muri.includes(id)) ?? null;
}

// ---- Modifiche alla forma (tutte restituiscono un nuovo progetto, senza toccare il vecchio: servono ad annulla/ripeti) ----

// Le aperture restano sul loro lato e lo seguono: stessa posizione in proporzione, larghezza in metri (ridotta se il lato si accorcia)
export function adattaAperture(vecchi: Punto[], nuovi: Punto[], aperture: Apertura[]): Apertura[] {
  const n = vecchi.length;
  return aperture.map((ap) => {
    const vecchia = distanza(vecchi[ap.lato], vecchi[(ap.lato + 1) % n]);
    const nuova = distanza(nuovi[ap.lato], nuovi[(ap.lato + 1) % n]);
    if (!(vecchia > 0) || !(nuova > 0) || Math.abs(nuova - vecchia) < 1e-9) return ap;
    const larghezza = Math.min(ap.larghezza, nuova);
    const centro = ((ap.posizione + ap.larghezza / 2) / vecchia) * nuova;
    return { ...ap, larghezza, posizione: Math.min(Math.max(centro - larghezza / 2, 0), nuova - larghezza) };
  });
}

// Un lato «verificato» (misurato col metro) è bloccato: i suoi due angoli non si muovono finché non si toglie la spunta.
export function lungoVerificato(s: Stanza, i: number): boolean {
  return s.stati[i] === "verificata";
}
// Un angolo è bloccato se almeno uno dei due lati che vi arrivano è verificato
export function puntoBloccato(s: Stanza, i: number): boolean {
  const n = s.punti.length;
  return lungoVerificato(s, ((i % n) + n) % n) || lungoVerificato(s, (i - 1 + n) % n);
}

// Sposta un angolo della stanza (coordinate della stanza). I due lati toccati tornano "abbozzati".
function conPunto(s: Stanza, i: number, nuovo: Punto): Stanza {
  if (puntoBloccato(s, i)) return s;
  const punti = s.punti.map((q, j) => (j === i ? { x: nuovo.x, y: nuovo.y } : q));
  return {
    ...s,
    punti,
    stati: invalidaLatiDiPunto(s.stati, i),
    dubbi: s.dubbi.filter((d) => d !== i),
    aperture: adattaAperture(s.punti, punti, s.aperture),
  };
}

// Sposta un angolo della stanza. Di norma si muove SOLO quell'angolo: le stanze vicine restano dove sono e, se il muro
// non combacia più, a fine trascinamento (normalizzaMuri) smette di essere condiviso.
// Con "collegati" si muovono anche gli angoli delle altre stanze che erano nello stesso punto.
export function spostaPuntoProg(p: Progetto, stanzaId: string, i: number, nuovo: Punto, collegati = false): Progetto {
  const s = p.stanze.find((x) => x.id === stanzaId);
  if (!s || !s.punti[i]) return p;
  const vecchioW = aMondo(s, s.punti[i]);
  const nuovoW = aMondo(s, nuovo);
  return {
    ...p,
    stanze: p.stanze.map((r) => {
      if (r.id === stanzaId) return conPunto(r, i, nuovo);
      if (!collegati) return r;
      let out = r;
      r.punti.forEach((q, j) => {
        if (distanza(aMondo(r, q), vecchioW) <= TOLLERANZA_COINCIDENZA) out = conPunto(out, j, daMondo(r, nuovoW));
      });
      return out;
    }),
  };
}

// Applica una serie di nuovi punti (correzioni dal pannello misure) con le stesse regole di spostaPuntoProg,
// poi imposta gli stati dei lati come richiesto e ricontrolla i muri condivisi.
export function cambiaPuntiProg(p: Progetto, stanzaId: string, punti: Punto[], verificati: number[], daInvalidare: number[] = []): Progetto {
  const s0 = p.stanze.find((x) => x.id === stanzaId);
  if (!s0 || punti.length !== s0.punti.length) return p;
  // un angolo di un lato verificato non si sposta: si rifiuta tutta la modifica
  if (punti.some((pt, j) => (pt.x !== s0.punti[j].x || pt.y !== s0.punti[j].y) && puntoBloccato(s0, j))) return p;
  let q = p;
  punti.forEach((pt, j) => {
    if (pt.x !== s0.punti[j].x || pt.y !== s0.punti[j].y) q = spostaPuntoProg(q, stanzaId, j, pt);
  });
  const stati = s0.stati.map((x, i) => (verificati.includes(i) ? "verificata" : daInvalidare.includes(i) ? "abbozzata" : x)) as StatoLato[];
  return normalizzaMuri({ ...q, stanze: q.stanze.map((r) => (r.id === stanzaId ? { ...r, stati } : r)) });
}

// Divide un lato (e aggiunge il muro nuovo con lo stesso spessore)
export function dividiLatoProg(p: Progetto, stanzaId: string, i: number, d?: number): Progetto {
  const s = p.stanze.find((x) => x.id === stanzaId);
  if (!s || !s.punti[i]) return p;
  const nuova = dividiLato(s, i, d);
  return {
    ...p,
    stanze: p.stanze.map((r) => (r.id === stanzaId ? nuova : r)),
    muri: [...p.muri, muroCopia(p, s.muri[i], nuova.muri[i + 1])],
  };
}

export function spostaStanza(p: Progetto, stanzaId: string, origine: Punto): Progetto {
  return { ...p, stanze: p.stanze.map((r) => (r.id === stanzaId ? { ...r, origine: { x: origine.x, y: origine.y } } : r)) };
}

// Ruota la stanza attorno al suo centro
export function ruotaStanza(p: Progetto, stanzaId: string, delta: number): Progetto {
  const s = p.stanze.find((x) => x.id === stanzaId);
  if (!s) return p;
  const lc = { x: s.punti.reduce((t, q) => t + q.x, 0) / s.punti.length, y: s.punti.reduce((t, q) => t + q.y, 0) / s.punti.length };
  const w = aMondo(s, lc);
  const rotazione = s.rotazione + delta;
  const r0 = aMondo({ origine: { x: 0, y: 0 }, rotazione }, lc);
  return { ...p, stanze: p.stanze.map((r) => (r.id === stanzaId ? { ...r, rotazione, origine: { x: w.x - r0.x, y: w.y - r0.y } } : r)) };
}

// Una porta/finestra trascinata resta attaccata al lato più vicino (misurato sulla linea centrale del muro).
// "centro" è il punto dove la si porta, in coordinate della stanza.
export function riagganciaApertura(s: Stanza, idApertura: number, centro: Punto): Stanza {
  const ap = s.aperture.find((a) => a.id === idApertura);
  if (!ap) return s;
  const v = latoPiuVicino(s.punti, centro);
  const a = s.punti[v.lato];
  const b = s.punti[(v.lato + 1) % s.punti.length];
  const lung = distanza(a, b);
  const larghezza = Math.min(ap.larghezza, lung);
  const posizione = Math.min(Math.max(v.t - larghezza / 2, 0), Math.max(lung - larghezza, 0));
  return { ...s, aperture: s.aperture.map((x) => (x.id === idApertura ? { ...x, lato: v.lato, posizione, larghezza } : x)) };
}

// ---- Pulizia: angoli doppi e "spuntoni" ----

// Toglie dalla stanza l'angolo i insieme al lato che parte da lui (aperture, stati e muri seguono; quelle sul lato tolto spariscono)
function senzaAngolo(s: Stanza, i: number): Stanza {
  const punti = s.punti.filter((_, j) => j !== i).map((q) => ({ ...q }));
  return {
    ...s,
    punti,
    originali: punti.map((q) => ({ ...q })),
    stati: s.stati.filter((_, j) => j !== i),
    muri: s.muri.filter((_, j) => j !== i),
    aperture: s.aperture.filter((a) => a.lato !== i).map((a) => (a.lato > i ? { ...a, lato: a.lato - 1 } : a)),
    dubbi: s.dubbi.filter((d) => d !== i).map((d) => (d > i ? d - 1 : d)),
    ...(s.altezzeAngoli && s.altezzeAngoli.length === s.punti.length ? { altezzeAngoli: s.altezzeAngoli.filter((_, j) => j !== i) } : {}),
  };
}

// Una stanza non deve avere due angoli uguali di fila (lato lungo zero) né "spuntoni" (si va avanti e si torna indietro
// sulla stessa linea): sono doppioni che danno artefatti quando si sposta un angolo. Restano sempre almeno 3 angoli.
export function pulisciStanza(s: Stanza, tol: number = 0.01): Stanza {
  let r = s;
  for (let giro = 0; giro < 100 && r.punti.length > 3; giro++) {
    const n = r.punti.length;
    let fatto = false;
    for (let i = 0; i < n; i++) {
      const succ = r.punti[(i + 1) % n];
      const prec = r.punti[(i - 1 + n) % n];
      if (distanza(r.punti[i], succ) <= tol || distanza(prec, succ) <= tol) {
        // doppione o punta di spillo: si toglie l'angolo i (nel secondo caso resta un doppione, tolto al giro dopo)
        r = senzaAngolo(r, i);
        fatto = true;
        break;
      }
    }
    if (!fatto) break;
  }
  return r;
}

// Toglie gli angoli "di spezzatura" rimasti dopo che due stanze si sono accostate e poi allontanate:
// un angolo con i due lati in linea retta (a meno di 1 cm), dello stesso tipo di muro e senza un angolo di un'altra stanza
// sopra, non serve a niente e viene tolto. Porte, finestre e punti di riferimento passano sul lato unito.
export function unisciTratti(p: Progetto, tol: number = RAGGIO_AGGANCIO): Progetto {
  let out = p;
  for (let giro = 0; giro < 500; giro++) {
    let fatto = false;
    const mondo = out.stanze.map((s) => puntiMondo(s));
    cerca: for (let si = 0; si < out.stanze.length; si++) {
      const s = out.stanze[si];
      const n = s.punti.length;
      if (n <= 3) continue;
      for (let i = 0; i < n; i++) {
        const prima = (i - 1 + n) % n;
        const A = s.punti[prima];
        const P = s.punti[i];
        const B = s.punti[(i + 1) % n];
        const lAB = distanza(A, B);
        if (lAB < 1e-6) continue;
        const perp = Math.abs((P.x - A.x) * (B.y - A.y) - (P.y - A.y) * (B.x - A.x)) / lAB;
        const t = ((P.x - A.x) * (B.x - A.x) + (P.y - A.y) * (B.y - A.y)) / (lAB * lAB);
        if (perp > 0.01 || t <= 0 || t >= 1) continue;
        const mp = out.muri.find((m) => m.id === s.muri[prima]);
        const mi = out.muri.find((m) => m.id === s.muri[i]);
        if ((mp?.spessore ?? SPESSORE_MURO) !== (mi?.spessore ?? SPESSORE_MURO) || (mp?.allineamento ?? "centro") !== (mi?.allineamento ?? "centro")) continue;
        const w = mondo[si][i];
        if (mondo.some((pts, k) => k !== si && pts.some((q) => distanza(q, w) <= tol))) continue;
        // unisco i lati prima e i in un lato solo
        const lungPrima = distanza(A, P);
        const np = (k: number) => (k < i ? k : k - 1);
        const punti = s.punti.filter((_, j) => j !== i).map((q) => ({ ...q }));
        const m = punti.length;
        const fusione = np(prima);
        const stati = s.stati.filter((_, j) => j !== i);
        stati[fusione] = s.stati[prima] === "verificata" && s.stati[i] === "verificata" ? "verificata" : "abbozzata";
        const aperture = s.aperture.map((ap) => {
          if (ap.lato === i) return { ...ap, lato: fusione, posizione: ap.posizione + lungPrima };
          return { ...ap, lato: np(ap.lato) };
        });
        const nuova: Stanza = {
          ...s,
          punti,
          originali: punti.map((q) => ({ ...q })),
          stati,
          muri: s.muri.filter((_, j) => j !== i),
          aperture,
          dubbi: s.dubbi.filter((d) => d !== i).map((d) => (d > i ? d - 1 : d)),
          ...(s.altezzeAngoli && s.altezzeAngoli.length === n ? { altezzeAngoli: s.altezzeAngoli.filter((_, j) => j !== i) } : {}),
        };
        void m;
        out = { ...out, stanze: out.stanze.map((r, k) => (k === si ? nuova : r)) };
        fatto = true;
        break cerca;
      }
    }
    if (!fatto) break;
  }
  return out;
}

// ---- Muri condivisi: riconoscimento automatico ----

type LatoMondo = { s: number; i: number; a: Punto; b: Punto };

function latiMondo(p: Progetto): LatoMondo[] {
  const out: LatoMondo[] = [];
  p.stanze.forEach((s, si) => {
    const w = puntiMondo(s);
    w.forEach((a, i) => out.push({ s: si, i, a, b: w[(i + 1) % w.length] }));
  });
  return out;
}

const coincidono = (x: LatoMondo, y: LatoMondo, tol: number) =>
  (distanza(x.a, y.a) <= tol && distanza(x.b, y.b) <= tol) || (distanza(x.a, y.b) <= tol && distanza(x.b, y.a) <= tol);

function conMuro(p: Progetto, si: number, lato: number, id: string): Progetto {
  return { ...p, stanze: p.stanze.map((r, k) => (k === si ? { ...r, muri: r.muri.map((m, j) => (j === lato ? id : m)) } : r)) };
}

// Controlla i muri di tutto il progetto. Da chiamare quando si finisce di spostare qualcosa:
// 1) un muro "condiviso" i cui lati non combaciano più viene separato;
// 2) due lati vicini (entro "tol") e paralleli che si sovrappongono per più di 5 cm diventano UN muro:
//    se uno è più lungo dell'altro viene spezzato nei punti di sovrapposizione;
// 3) i punti dei lati condivisi vengono portati a coincidere esattamente.
export function normalizzaMuri(prog: Progetto, tol: number = RAGGIO_AGGANCIO): Progetto {
  // 0) niente angoli doppi o spuntoni dentro la stessa stanza
  let p: Progetto = { ...prog, stanze: prog.stanze.map((s) => pulisciStanza(s)) };

  // 0b) via i punti di spezzatura che non servono più (stanze accostate e poi spostate)
  p = unisciTratti(p, tol);

  // 1) separa i muri che non combaciano più
  const visti = new Map<string, LatoMondo>();
  for (const l of latiMondo(p)) {
    const id = p.stanze[l.s].muri[l.i];
    const rif = visti.get(id);
    if (!rif) visti.set(id, l);
    else if (rif.s === l.s || !coincidono(rif, l, tol)) {
      const nuovo = nuovoId();
      p = { ...conMuro(p, l.s, l.i, nuovo), muri: [...p.muri, muroCopia(p, id, nuovo)] };
    }
  }

  // 2) spezza i lati che si sovrappongono solo in parte
  for (let giro = 0; giro < 60; giro++) {
    const lati = latiMondo(p);
    let spezzato = false;
    cerca: for (const A of lati) {
      for (const B of lati) {
        if (B.s <= A.s) continue;
        const La = distanza(A.a, A.b);
        const Lb = distanza(B.a, B.b);
        if (La < 1e-6 || Lb < 1e-6) continue;
        const ux = (A.b.x - A.a.x) / La;
        const uy = (A.b.y - A.a.y) / La;
        const par = (q: Punto) => (q.x - A.a.x) * ux + (q.y - A.a.y) * uy;
        const perp = (q: Punto) => Math.abs((q.x - A.a.x) * uy - (q.y - A.a.y) * ux);
        if (perp(B.a) > tol || perp(B.b) > tol) continue;
        const t1 = par(B.a);
        const t2 = par(B.b);
        const lo = Math.max(0, Math.min(t1, t2));
        const hi = Math.min(La, Math.max(t1, t2));
        if (hi - lo < 0.05) continue;
        const sulA = [hi, lo].filter((d) => d > tol && d < La - tol);
        const vbx = (B.b.x - B.a.x) / Lb;
        const vby = (B.b.y - B.a.y) / Lb;
        const sulB = [hi, lo]
          .map((d) => ({ x: A.a.x + ux * d, y: A.a.y + uy * d }))
          .map((q) => (q.x - B.a.x) * vbx + (q.y - B.a.y) * vby)
          .filter((d) => d > tol && d < Lb - tol)
          .sort((x, y) => y - x);
        if (sulA.length === 0 && sulB.length === 0) continue;
        for (const d of sulA) p = dividiLatoProg(p, p.stanze[A.s].id, A.i, d);
        for (const d of sulB) p = dividiLatoProg(p, p.stanze[B.s].id, B.i, d);
        spezzato = true;
        break cerca;
      }
    }
    if (!spezzato) break;
  }

  // 3) unisci i lati coincidenti: stesso muro, stessi punti
  for (let giro = 0; giro < 300; giro++) {
    const lati = latiMondo(p);
    let fatto = false;
    cerca2: for (const A of lati) {
      for (const B of lati) {
        if (B.s <= A.s || !coincidono(A, B, tol)) continue;
        const idA = p.stanze[A.s].muri[A.i];
        const sB = p.stanze[B.s];
        const stessoVerso = distanza(A.a, B.a) <= distanza(A.a, B.b);
        const n = sB.punti.length;
        // gli angoli di B vanno portati su quelli di A
        const mosse: [number, Punto][] = [
          [B.i, stessoVerso ? A.a : A.b],
          [(B.i + 1) % n, stessoVerso ? A.b : A.a],
        ];
        const daSpostare = mosse.filter(([j, w]) => distanza(aMondo(sB, sB.punti[j]), w) > 0.0005);
        if (sB.muri[B.i] !== idA || daSpostare.length) {
          let q = sB.muri[B.i] === idA ? p : conMuro(p, B.s, B.i, idA);
          if (daSpostare.length) {
            q = {
              ...q,
              stanze: q.stanze.map((r, k) => {
                if (k !== B.s) return r;
                let out = r;
                for (const [j, w] of daSpostare) out = conPunto(out, j, daMondo(r, w));
                return out;
              }),
            };
          }
          p = q;
          fatto = true;
          break cerca2;
        }
      }
    }
    if (!fatto) break;
  }

  // 3b) il giunto dei lati può aver creato doppioni: ripulisci ancora
  p = { ...p, stanze: p.stanze.map((s) => pulisciStanza(s)) };

  // 4) togli i muri che nessun lato richiama più
  const usati = new Set(p.stanze.flatMap((s) => s.muri));
  const muri = p.muri.filter((m) => usati.has(m.id));
  return muri.length === p.muri.length ? p : { ...p, muri };
}

export type RigaRiepilogo = {
  id: string;
  numero: number; // numero della stanza: lo stesso nel Riepilogo e nel disegno
  nome: string;
  area: number;
  perimetro: number;
  verificati: number;
  lati: number;
  aperture: number;
};

// Numero di ogni stanza (1, 2, 3…) nell'ordine del progetto, tutti i piani insieme: lo usano Riepilogo e disegno
export function numeriStanze(p: Progetto): Record<string, number> {
  const m: Record<string, number> = {};
  p.stanze.forEach((s, i) => { m[s.id] = i + 1; });
  return m;
}

export function riepilogo(p: Progetto): { righe: RigaRiepilogo[]; areaTotale: number } {
  const righe = p.stanze.map((s, i) => ({
    id: s.id,
    numero: i + 1,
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

// Stanza letta dal file: la posa e i muri possono mancare (progetti salvati con la versione 1)
type StanzaLetta = Omit<Stanza, "origine" | "rotazione" | "muri"> & Partial<Pick<Stanza, "origine" | "rotazione" | "muri">>;

function leggiStanza(v: unknown): StanzaLetta | null {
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
      (a.tipo === "porta" || a.tipo === "finestra" || a.tipo === "passaggio" || a.tipo === "riferimento") &&
      num(a.posizione) &&
      num(a.larghezza),
  );
  const copia = (pp: Punto[]) => pp.map((p) => ({ x: p.x, y: p.y }));
  const originali =
    Array.isArray(s.originali) && s.originali.length === n && s.originali.every(punto) ? copia(s.originali) : copia(s.punti);
  const muri = Array.isArray(s.muri) && s.muri.length === n && s.muri.every((m) => typeof m === "string" && m) ? [...s.muri] : undefined;
  return {
    id: typeof s.id === "string" && s.id ? s.id : nuovoId(),
    nome: typeof s.nome === "string" ? s.nome : "",
    punti: copia(s.punti),
    originali,
    stati,
    aperture,
    dubbi: Array.isArray(s.dubbi) ? s.dubbi.filter((d) => Number.isInteger(d) && d >= 0 && d < n) : [],
    metodo: typeof s.metodo === "string" ? s.metodo : "inserimento manuale",
    origine: punto(s.origine) ? { x: s.origine.x, y: s.origine.y } : undefined,
    rotazione: num(s.rotazione) ? s.rotazione : undefined,
    muri,
    ...(s.bloccata === true ? { bloccata: true } : {}),
    ...(typeof s.piano === "string" && s.piano ? { piano: s.piano } : {}),
    ...(num(s.altezza) && s.altezza > 0 ? { altezza: s.altezza } : {}),
    ...(Array.isArray(s.altezzeAngoli) && s.altezzeAngoli.length === n && s.altezzeAngoli.every((x) => num(x) && x > 0) ? { altezzeAngoli: [...s.altezzeAngoli] } : {}),
  };
}

// Restituisce le stanze valide di un testo JSON (null se il file non è un rilievo).
// Accetta la versione 1 (solo stanze) e la versione 2; restituisce sempre la 2.
export function leggiProgetto(testo: string): Progetto | null {
  try {
    const d = JSON.parse(testo) as { versione?: unknown; stanze?: unknown; muri?: unknown; corrente?: unknown } | null;
    if (!d || (d.versione !== 1 && d.versione !== 2) || !Array.isArray(d.stanze)) return null;
    const lette = d.stanze.map(leggiStanza).filter((s): s is StanzaLetta => s !== null);
    // id unici
    const visti = new Set<string>();
    for (const s of lette) {
      while (visti.has(s.id)) s.id = nuovoId();
      visti.add(s.id);
    }

    // muri conosciuti (versione 2)
    const noti = new Map<string, { spessore: number; allineamento?: AllineamentoMuro; bloccato?: boolean }>();
    if (Array.isArray(d.muri)) {
      for (const m of d.muri as Partial<Muro>[]) {
        if (m && typeof m.id === "string" && m.id && num(m.spessore) && m.spessore > 0 && m.spessore <= 1)
          noti.set(m.id, { spessore: m.spessore, ...(m.allineamento === "interno" || m.allineamento === "esterno" ? { allineamento: m.allineamento } : {}), ...(m.bloccato === true ? { bloccato: true } : {}) });
      }
    }

    // migrazione: le stanze senza posizione vengono messe in fila (ognuna ruotata col primo lato orizzontale)
    const stanze: Stanza[] = [];
    for (const l of lette) {
      const rotazione = l.rotazione ?? rotazioneIniziale(l.punti);
      const origine = l.origine ?? origineAccanto(stanze, l.punti, rotazione);
      stanze.push({ ...l, rotazione, origine, muri: l.muri ?? l.punti.map(() => nuovoId()) });
    }
    const muri: Muro[] = [];
    const presenti = new Set<string>();
    for (const s of stanze) {
      for (const id of s.muri) {
        if (presenti.has(id)) continue;
        presenti.add(id);
        muri.push({ id, spessore: noti.get(id)?.spessore ?? SPESSORE_MURO, ...(noti.get(id)?.allineamento ? { allineamento: noti.get(id)!.allineamento } : {}), ...(noti.get(id)?.bloccato ? { bloccato: true } : {}) });
      }
    }
    const corrente = stanze.some((s) => s.id === d.corrente) ? (d.corrente as string) : (stanze[0]?.id ?? null);
    const linee: Linea[] = (Array.isArray((d as { linee?: unknown }).linee) ? ((d as { linee?: unknown }).linee as Partial<Linea>[]) : [])
      .filter((l): l is Linea => !!l && typeof l.id === "string" && !!l.id && punto(l.a) && punto(l.b) && num(l.spessore) && l.spessore > 0 && l.spessore <= 1)
      .map((l) => ({ id: l.id, a: { x: l.a.x, y: l.a.y }, b: { x: l.b.x, y: l.b.y }, spessore: l.spessore, ...(l.bloccata === true ? { bloccata: true } : {}), ...(typeof l.piano === "string" && l.piano ? { piano: l.piano } : {}) }));
    const piani: Piano[] = (Array.isArray((d as { piani?: unknown }).piani) ? ((d as { piani?: unknown }).piani as Partial<Piano>[]) : [])
      .filter((x): x is Piano => !!x && typeof x.id === "string" && !!x.id && typeof x.nome === "string")
      .map((x) => ({ id: x.id, nome: x.nome }));
    return { versione: 2, stanze, muri, corrente, ...(linee.length ? { linee } : {}), ...(piani.length ? { piani } : {}) };
  } catch {
    return null;
  }
}
