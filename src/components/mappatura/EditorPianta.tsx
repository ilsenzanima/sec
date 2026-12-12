"use client";

import Ico from "./IconeEditor";
import { aggiungiPiano, eliminaPiano, elencoPiani, pianoDi, rinominaPiano, riunisciPiano, spostaPiano, vistaPiano } from "@/lib/mappatura/piani";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { area, distanza, fmtMetri, fmtMq, sigle, trattoApertura, NOME_APERTURA, type Apertura, type Punto, type TipoApertura, type Unita } from "@/lib/mappatura/geometria";
import {
  agganciaPunto,
  agganciaStanza,
  vincolaMovimento,
  daMondo,
  TOLLERANZA_COINCIDENZA,
  type Guida,
  type Lato,
  type OpzioniAggancio,
} from "@/lib/mappatura/aggancio";
import {
  allineamentoDi,
  altezzaBase,
  altezzeAngoliDi,
  impostaAltezzaAngolo,
  dividiLatoProg,
  impostaAllineamento,
  impostaSpessoreMuroIntero,
  normalizzaMuri,
  numeriStanze,
  riagganciaApertura,
  ruotaStanza,
  spessoreDi,
  spostaPuntoProg,
  spostaStanza,
  stanzaCondivisa,
  type Progetto,
  type Stanza,
  puntoBloccato,
} from "@/lib/mappatura/progetto";
import { angoliMuri, poligonoTratto, type MuroPx } from "@/lib/mappatura/muri-disegno";
import EditorTraccia from "./EditorTraccia";
import { ModaleAltezza, ModaleApertura, ModaleForme, ModaleLinea, ModaleMuretto, ModaleStanza, type EsitoApertura, type EsitoLinea } from "./EditorModali";
import {
  aggiungiApertura,
  aggiungiForma,
  aggiungiFormaInPunto,
  aggiungiLinea,
  aggiungiLineaDaPunto,
  aggiungiTraccia,
  clonaLinea,
  clonaMuroComeMuretto,
  eliminaLinea,
  impostaLunghezzaLinea,
  linee as lineeDi,
  modificaLinea,
  dentroPoligono,
  distanzaDaSegmento,
  duplicaStanza,
  eliminaAngolo,
  eliminaApertura,
  eliminaStanza,
  FORME,
  impostaLunghezzaLato,
  LARGHEZZA_APERTURA,
  latoVicinoMondo,
  modificaApertura,
  puntiMondo,
  type Forma,
} from "@/lib/mappatura/editor";

// ---- Editor a schermo intero della pianta (stile "app di disegno"): canvas con pan, zoom e selezione ----
// Il canvas è un unico SVG; la vista (centro + pixel per metro) è locale. La pagina NON si ingrandisce:
// zoom e pan agiscono solo sul disegno, barre e pulsanti restano fissi.

/** Misure nette di un muro (m): `lungM` = lunghezza lungo la faccia del muro, `internaM` = lunghezza della faccia finita verso la stanza */
export type MisureNette = (stanzaId: string, lato: number) => { lungM: number; internaM: number; spessoreMuroM: number };
type Vista = { cx: number; cy: number; k: number }; // centro (mondo, m) e pixel per metro
const K_MIN = 6;
const K_MAX = 700;

export type SelEditor =
  | { t: "stanza"; s: string }
  | { t: "punto"; s: string; i: number }
  | { t: "lato"; s: string; i: number }
  | { t: "apertura"; s: string; id: number }
  | { t: "linea"; s: string; p?: "a" | "b" }
  | null;
type Sel = SelEditor;
type Modifica =
  | { k: "stanza"; id: string; p0: Punto; origine0: Punto; vertici0: Punto[]; fissiP: Punto[]; fissiL: Lato[] }
  | { k: "punto"; id: string; i: number; p0: Punto; v0: Punto; dirs: Punto[]; fissiP: Punto[]; fissiL: Lato[] }
  | { k: "lato"; id: string; i: number; p0: Punto; a0: Punto; b0: Punto; fissiP: Punto[]; fissiL: Lato[] }
  | { k: "apertura"; id: string; aid: number }
  | { k: "linea"; id: string; parte: "linea" | "a" | "b"; p0: Punto; a0: Punto; b0: Punto; fissiP: Punto[]; fissiL: Lato[] };

type Gesto =
  | { tipo: "attesa"; pid: number; x0: number; y0: number; target: Sel }
  | { tipo: "pan"; pid: number; x: number; y: number }
  | { tipo: "modifica"; pid: number; m: Modifica }
  | { tipo: "pinch"; d0: number; k0: number; w0: Punto }
  | { tipo: "nessuno" };

export type StatoSalvataggio = "salvato" | "salvo" | "errore" | "conflitto";

const VERDE = "#5be3a0";
const MURO = "#c9d4ff";
const CONTORNO_MURO = "#6e7fd6"; // bordo del muro, un po' più scuro del riempimento
const SFONDO = "#0b1020";
const FLOOR = "#141c3a";
const FLOOR_SEL = "#173247";

// normale rivolta verso l'INTERNO della stanza, per un lato con direzione (ux,uy) in coordinate schermo (y verso il basso)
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

export type Sezione = "stanza" | "riepilogo" | "salvataggio";

function EditorPiantaBase({
  prog,
  onApplica,
  onInizio,
  onSeleziona,
  annulla,
  ripeti,
  puoAnnullare,
  puoRipetere,
  stato,
  unita,
  onUnita,
  onRileva,
  onCompletaLato,
  avviso,
  onChiudiAvviso,
  renderPannello,
  numeri,
  onVai,
  vaiId,
  onVaiFatto,
  fantasma,
  onOverlay,
  lettura,
  indietro,
  onIndietro,
}: {
  onIndietro?: () => void; // se c'è, la freccia lo chiama (salva e poi torna) invece di cambiare pagina subito
  indietro?: string; // dove porta la freccia in alto a sinistra (il progetto da cui si è arrivati)
  // Modalità SOLA LETTURA (vista «Calcolo materiali»): stesso disegno, zoom e pan; i muri si scelgono col tocco ma nulla si modifica.
  // "azioni" disegna la barra con i pulsanti per il muro scelto (per esempio «+ Controparete»).
  lettura?: { titolo: string; indietro: string; modifica: string; azioni: (sel: SelEditor, misure: MisureNette) => React.ReactNode;
    /** Ingombri da disegnare accanto a un muro (es. una controparete): spessore vero in metri, colore a scelta.
     *  `priorita` (0 = la più vecchia): agli incroci la fascia con priorità più alta arriva fino al muro, l'altra si ferma sulla sua faccia. */
    sovrapposizioni?: { id: string; stanzaId: string; lato: number; spessoreM: number; colore: string; priorita: number }[];
  };
  onOverlay?: (aperto: boolean) => void; // c'è un pannello o una finestra aperta: il selettore del piano si nasconde
  fantasma?: { stanze: Punto[][]; linee: [Punto, Punto][] }; // il piano sotto, in trasparenza (coordinate del mondo)
  prog: Progetto;
  onApplica: (fn: (p: Progetto) => Progetto, chiave?: string) => void;
  onInizio: () => void;
  onSeleziona: (id: string) => void;
  annulla: () => void;
  ripeti: () => void;
  puoAnnullare: boolean;
  puoRipetere: boolean;
  stato: StatoSalvataggio;
  unita: Unita;
  onUnita: (u: Unita) => void;
  onRileva: (attaccaA?: { stanza: string; lato: number }) => void; // apre il rilievo AR/misure esistente (la stanza nasce accanto al muro, se indicato)
  numeri: Record<string, number>; // numero di ogni stanza (lo stesso del Riepilogo)
  onVai: (id: string) => void; // dal Riepilogo: vai a questa stanza (cambia piano se serve)
  vaiId: string | null; // stanza da raggiungere appena è sul piano mostrato
  onVaiFatto: () => void;
  avviso?: string | null; // messaggio breve in alto (per esempio l'esito dei punti mancanti)
  onChiudiAvviso?: () => void;
  onCompletaLato: (stanza: string, lato: number) => void; // nuovo giro AR su un muro per aggiungere i punti mancanti
  renderPannello: (sezione: Sezione, focus?: "misure" | "aperture", vaiA?: (id: string) => void) => React.ReactNode; // misure della stanza, riepilogo, salvataggio: restano dentro l'editor
}) {
  const radice = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [dim, setDim] = useState({ w: 0, h: 0 });
  const [vista, setVistaState] = useState<Vista>({ cx: 0, cy: 0, k: 60 });
  const vistaRef = useRef(vista);
  const dimRef = useRef(dim);
  dimRef.current = dim;
  const progRef = useRef(prog);
  progRef.current = prog;

  const [sel, setSelState] = useState<Sel>(null);
  const selRef = useRef<Sel>(null);
  const [modale, setModale] = useState<null | "linea" | "apertura" | "stanza" | "forme" | "muretto" | "traccia" | "altezza" | "altezzaAngolo">(null);
  const [formeAttacca, setFormeAttacca] = useState<{ stanza: string; lato: number } | null>(null);
  const [tracciaDa, setTracciaDa] = useState<{ punto: Punto; nome: string } | null>(null); // partenza del tracciamento a mano
  const [avvisoLocale, setAvvisoLocale] = useState<string | null>(null);
  const [formeDaPunto, setFormeDaPunto] = useState<Punto | null>(null); // nuova stanza che parte da un punto di riferimento
  const [menu, setMenu] = useState(false);
  const [menuDx, setMenuDx] = useState<{ x: number; y: number } | null>(null); // menu del tasto destro (desktop)
  const [sezione, setSezione] = useState<Sezione | null>(null);
  const [focus, setFocus] = useState<"misure" | "aperture" | undefined>(undefined);
  const [impostazioni, setImpostazioni] = useState(false);
  const [aggancio, setAggancio] = useState(true);
  // quote dei lati: spente / solo stanza scelta / tutte; e per ogni muro da che parte (valgono solo in questa sessione)
  const [modoQuote, setModoQuote] = useState<"spento" | "selezionato" | "tutto">("selezionato");
  const [latoQuota, setLatoQuota] = useState<Record<string, "fuori" | "dentro" | "nascosta">>({});
  const [griglia, setGriglia] = useState(0);
  const [guida, setGuida] = useState<Guida>(null);
  const [confermaElimina, setConfermaElimina] = useState(false);
  const [altroAperto, setAltroAperto] = useState(false); // menu «⋯» della barra azioni

  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gesto = useRef<Gesto>({ tipo: "nessuno" });
  const shiftRef = useRef(false); // Shift premuto (tastiera del PC): vincola il movimento
  const aggRef = useRef({ aggancio, griglia });
  aggRef.current = { aggancio, griglia };
  // con una finestra aperta i tasti (Canc, Esc) non toccano il disegno
  const bloccoRef = useRef(false);
  bloccoRef.current = modale !== null || sezione !== null;

  const setVista = useCallback((v: Vista) => {
    vistaRef.current = v;
    setVistaState(v);
  }, []);
  const setSel = useCallback((s: Sel) => {
    selRef.current = s;
    setSelState(s);
    setConfermaElimina(false);
    setAltroAperto(false);
  }, []);

  // ---- Pagina ferma: niente zoom della pagina mentre l'editor è aperto ----
  useEffect(() => {
    const meta = document.querySelector('meta[name="viewport"]');
    const prima = meta?.getAttribute("content") ?? null;
    meta?.setAttribute("content", "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover");
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const blocca = (e: Event) => e.preventDefault(); // iOS: gesti di pizzica sulla pagina
    document.addEventListener("gesturestart", blocca);
    document.addEventListener("gesturechange", blocca);
    return () => {
      if (meta && prima !== null) meta.setAttribute("content", prima);
      document.body.style.overflow = overflow;
      document.removeEventListener("gesturestart", blocca);
      document.removeEventListener("gesturechange", blocca);
    };
  }, []);

  // Dimensioni dell'area di disegno
  useEffect(() => {
    const el = radice.current;
    if (!el) return;
    const leggi = () => setDim({ w: el.clientWidth, h: el.clientHeight });
    leggi();
    const ro = new ResizeObserver(leggi);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---- Conversioni mondo (metri) <-> schermo (pixel) ----
  const toS = (p: Punto, v: Vista = vistaRef.current): Punto => ({
    x: dimRef.current.w / 2 + (p.x - v.cx) * v.k,
    y: dimRef.current.h / 2 + (p.y - v.cy) * v.k,
  });
  const toW = (x: number, y: number, v: Vista = vistaRef.current): Punto => ({
    x: v.cx + (x - dimRef.current.w / 2) / v.k,
    y: v.cy + (y - dimRef.current.h / 2) / v.k,
  });

  const adatta = useCallback(() => {
    const tutti = progRef.current.stanze.flatMap(puntiMondo);
    const { w, h } = dimRef.current;
    if (tutti.length === 0 || !w) {
      setVista({ cx: 0, cy: 0, k: 60 });
      return;
    }
    const xs = tutti.map((p) => p.x);
    const ys = tutti.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const bw = Math.max(maxX - minX, 0.5);
    const bh = Math.max(maxY - minY, 0.5);
    const k = Math.min(Math.max(Math.min((w - 48) / bw, (h - 230) / bh), K_MIN), 200);
    setVista({ cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, k });
  }, [setVista]);

  // Con il pannello della stanza aperto, la stanza si vede nella parte alta dello schermo (il pannello sta in basso)
  const centraStanza = useCallback(
    (id: string) => {
      const s = progRef.current.stanze.find((r) => r.id === id);
      const { w, h } = dimRef.current;
      if (!s || !w) return;
      const pts = puntiMondo(s);
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const bw = Math.max(Math.max(...xs) - Math.min(...xs), 0.5);
      const bh = Math.max(Math.max(...ys) - Math.min(...ys), 0.5);
      const alto = h * 0.4; // parte libera sopra il pannello
      const k = Math.min(Math.max(Math.min((w - 90) / bw, (alto - 150) / bh), K_MIN), 200);
      const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
      const yBersaglio = (alto + 56) / 2;
      setVista({ k, cx: mid.x, cy: mid.y - (yBersaglio - h / 2) / k });
    },
    [setVista],
  );

  // Dal Riepilogo: la stanza riempie lo schermo (sotto la barra azioni, sopra i pulsanti in basso)
  const zoomaStanza = useCallback(
    (id: string) => {
      const s = progRef.current.stanze.find((r) => r.id === id);
      const { w, h } = dimRef.current;
      if (!s || !w) return;
      const pts = puntiMondo(s);
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const bw = Math.max(Math.max(...xs) - Math.min(...xs), 0.5);
      const bh = Math.max(Math.max(...ys) - Math.min(...ys), 0.5);
      const alto = 128; // barra in alto + barra azioni
      const basso = 84;
      const k = Math.min(Math.max(Math.min((w - 70) / bw, (h - alto - basso - 40) / bh), K_MIN), 160);
      const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
      const yBersaglio = (alto + (h - basso)) / 2;
      setVista({ k, cx: mid.x, cy: mid.y - (yBersaglio - h / 2) / k });
    },
    [setVista],
  );

  // Prima misura: adatta la vista al disegno
  const adattato = useRef(false);
  useEffect(() => {
    if (!adattato.current && dim.w > 0) {
      adattato.current = true;
      adatta();
    }
  }, [dim.w, adatta]);

  const zoomIn = useCallback(
    (fattore: number, sx: number, sy: number) => {
      const v = vistaRef.current;
      const k = Math.min(Math.max(v.k * fattore, K_MIN), K_MAX);
      const w = toW(sx, sy, v);
      setVista({ k, cx: w.x - (sx - dimRef.current.w / 2) / k, cy: w.y - (sy - dimRef.current.h / 2) / k });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setVista],
  );

  // Rotella / pizzica del trackpad: zoom sul punto del cursore (listener nativo, per poter bloccare lo zoom della pagina)
  useEffect(() => {
    const el = radice.current;
    if (!el) return;
    function rotella(e: WheelEvent) {
      if ((e.target as HTMLElement).closest(".ed-ctx, .ed-altro, .ed-top, .ed-pannello, .ed-modale, .ed-menu")) return;
      e.preventDefault();
      const r = el!.getBoundingClientRect();
      const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      zoomIn(f, e.clientX - r.left, e.clientY - r.top);
    }
    el.addEventListener("wheel", rotella, { passive: false });
    return () => el.removeEventListener("wheel", rotella);
  }, [zoomIn]);

  // ---- Che cosa c'è sotto il dito ----
  function colpisci(sx: number, sy: number, soloMuri = false): Sel {
    const pr = progRef.current;
    const v = vistaRef.current;
    const q = { x: sx, y: sy };
    const sSel = selRef.current;
    const stanze = pr.stanze.map((s) => ({ s, ps: puntiMondo(s).map((p) => toS(p, v)) }));

    // muretti: gli estremi del muretto già scelto, poi un muretto qualsiasi
    const muretti = lineeDi(pr).map((l) => ({ l, a: toS(l.a, v), b: toS(l.b, v) }));
    if (!soloMuri && sSel?.t === "linea") {
      const r = muretti.find((x) => x.l.id === sSel.s);
      if (r) {
        const da = distanza(q, r.a);
        const db = distanza(q, r.b);
        if (Math.min(da, db) <= 24) return { t: "linea", s: r.l.id, p: da <= db ? "a" : "b" };
      }
    }
    if (!soloMuri) {
      let bl: Sel = null;
      let dl = 16;
      for (const r of muretti) {
        const d = distanzaDaSegmento(q, r.a, r.b);
        if (d < dl) {
          dl = d;
          bl = { t: "linea", s: r.l.id };
        }
      }
      if (bl) return bl;
    }

    if (soloMuri) {
      let best: Sel = null;
      let dBest = 28;
      for (const { s, ps } of stanze) {
        ps.forEach((a, i) => {
          const d = distanzaDaSegmento(q, a, ps[(i + 1) % ps.length]);
          if (d < dBest) {
            dBest = d;
            best = { t: "lato", s: s.id, i };
          }
        });
      }
      return best;
    }

    // 1) l'angolo già selezionato (più comodo da riprendere col dito)
    if (sSel?.t === "punto") {
      const r = stanze.find((x) => x.s.id === sSel.s);
      if (r && r.ps[sSel.i] && distanza(q, r.ps[sSel.i]) <= 26) return sSel;
    }
    // 2) un angolo qualsiasi
    let best: Sel = null;
    let dBest = 20;
    for (const { s, ps } of stanze) {
      ps.forEach((p, i) => {
        const d = distanza(q, p);
        if (d < dBest) {
          dBest = d;
          best = { t: "punto", s: s.id, i };
        }
      });
    }
    if (best) return best;
    // 3) porte e finestre
    dBest = 14;
    for (const { s, ps } of stanze) {
      for (const a of s.aperture) {
        const P = ps[a.lato];
        const Q = ps[(a.lato + 1) % ps.length];
        if (!P || !Q) continue;
        const lun = distanza(s.punti[a.lato], s.punti[(a.lato + 1) % s.punti.length]);
        const [t0, t1] = trattoApertura(a, lun);
        const d = distanzaDaSegmento(q, { x: P.x + (Q.x - P.x) * t0, y: P.y + (Q.y - P.y) * t0 }, { x: P.x + (Q.x - P.x) * t1, y: P.y + (Q.y - P.y) * t1 });
        if (d < dBest) {
          dBest = d;
          best = { t: "apertura", s: s.id, id: a.id };
        }
      }
    }
    if (best) return best;
    // 4) il muro già selezionato, poi un muro qualsiasi
    if (sSel?.t === "lato") {
      const r = stanze.find((x) => x.s.id === sSel.s);
      if (r && r.ps[sSel.i] && distanzaDaSegmento(q, r.ps[sSel.i], r.ps[(sSel.i + 1) % r.ps.length]) <= 18) return sSel;
    }
    dBest = 14;
    for (const { s, ps } of stanze) {
      ps.forEach((a, i) => {
        const d = distanzaDaSegmento(q, a, ps[(i + 1) % ps.length]);
        if (d < dBest) {
          dBest = d;
          best = { t: "lato", s: s.id, i };
        }
      });
    }
    if (best) return best;
    // 5) l'interno di una stanza (la stanza scelta ha la precedenza, poi quella disegnata per ultima)
    if (sSel?.t === "stanza") {
      const r = stanze.find((x) => x.s.id === sSel.s);
      if (r && dentroPoligono(q, r.ps)) return sSel;
    }
    for (let j = stanze.length - 1; j >= 0; j--) {
      if (dentroPoligono(q, stanze[j].ps)) return { t: "stanza", s: stanze[j].s.id };
    }
    return null;
  }

  // ---- Aggancio ----
  function opzioni(): OpzioniAggancio {
    const { aggancio: on, griglia: g } = aggRef.current;
    // circa 2 cm, ma mai meno di ~8 pixel sullo schermo (col dito non si aggancerebbe mai)
    return { raggio: on ? Math.max(0.02, 8 / vistaRef.current.k) : 0, griglia: g > 0 ? g : null };
  }

  // punti e lati delle altre stanze a cui ci si può agganciare (gli angoli già attaccati a quelli trascinati si muovono con loro)
  function fissiDi(pr: Progetto, escludi: string, ancore: Punto[]): { fissiP: Punto[]; fissiL: Lato[] } {
    const fissiP: Punto[] = [];
    const fissiL: Lato[] = [];
    for (const r of pr.stanze) {
      if (r.id === escludi) continue;
      const w = puntiMondo(r);
      const att = w.map((q) => ancore.some((a) => distanza(q, a) <= TOLLERANZA_COINCIDENZA));
      w.forEach((q, j) => {
        if (!att[j]) fissiP.push(q);
        const k = (j + 1) % w.length;
        if (!att[j] && !att[k]) fissiL.push([q, w[k]]);
      });
    }
    return { fissiP, fissiL };
  }

  function avviaModifica(t: NonNullable<Sel>, x: number, y: number): Modifica | null {
    const pr = progRef.current;
    if (t.t === "linea") {
      const l = lineeDi(pr).find((r) => r.id === t.s);
      if (!l || l.bloccata) return null;
      onInizio();
      // ci si aggancia ai punti e ai lati delle stanze e agli estremi degli altri muretti
      const fissiP: Punto[] = [];
      const fissiL: Lato[] = [];
      for (const r of pr.stanze) {
        const w = puntiMondo(r);
        w.forEach((q, j) => {
          fissiP.push(q);
          fissiL.push([q, w[(j + 1) % w.length]]);
        });
      }
      for (const o of lineeDi(pr)) if (o.id !== l.id) fissiP.push(o.a, o.b);
      return { k: "linea", id: l.id, parte: t.p ?? "linea", p0: toW(x, y), a0: { ...l.a }, b0: { ...l.b }, fissiP, fissiL };
    }
    const s = pr.stanze.find((r) => r.id === t.s);
    if (!s) return null;
    // stanza bloccata, o muro bloccato: non si trascina (il dito sposta la vista)
    const muroBloccato = (i: number) => !!pr.muri.find((m) => m.id === s.muri[i])?.bloccato;
    if (t.t === "stanza" || t.t === "punto" || t.t === "lato") {
      if (s.bloccata) return null;
      if (t.t === "lato" && muroBloccato(t.i)) return null;
      if (t.t === "punto" && (muroBloccato(t.i) || muroBloccato((t.i - 1 + s.punti.length) % s.punti.length))) return null;
      // lati «Verificati» (misurati col metro): gli angoli non si muovono; si può solo spostare tutta la stanza
      if (t.t === "punto" && puntoBloccato(s, t.i)) return null;
      if (t.t === "lato" && (puntoBloccato(s, t.i) || puntoBloccato(s, t.i + 1))) return null;
    }
    const mondo = puntiMondo(s);
    const p0 = toW(x, y);
    onInizio();
    if (t.t === "stanza") return { k: "stanza", id: s.id, p0, origine0: { ...s.origine }, vertici0: mondo, ...fissiDi(pr, s.id, []) };
    if (t.t === "punto") {
      // con Shift l'angolo può scorrere lungo i suoi due muri (oltre che in orizzontale e verticale)
      const n = mondo.length;
      const dirs = [mondo[(t.i + 1) % n], mondo[(t.i - 1 + n) % n]].map((q) => ({ x: q.x - mondo[t.i].x, y: q.y - mondo[t.i].y }));
      return { k: "punto", id: s.id, i: t.i, p0, v0: mondo[t.i], dirs, ...fissiDi(pr, s.id, [mondo[t.i]]) };
    }
    if (t.t === "lato") {
      const a0 = mondo[t.i];
      const b0 = mondo[(t.i + 1) % mondo.length];
      return { k: "lato", id: s.id, i: t.i, p0, a0, b0, ...fissiDi(pr, s.id, [a0, b0]) };
    }
    return { k: "apertura", id: s.id, aid: t.id };
  }

  function muoviModifica(m: Modifica, x: number, y: number) {
    const pw = toW(x, y);
    const o = opzioni();
    const shift = shiftRef.current;
    if (m.k === "linea") {
      const dx = pw.x - m.p0.x;
      const dy = pw.y - m.p0.y;
      if (m.parte === "linea") {
        let d = { x: dx, y: dy };
        if (shift) d = vincolaMovimento(d).delta;
        const r = shift ? { dx: 0, dy: 0, guida: null as Guida } : agganciaStanza([{ x: m.a0.x + d.x, y: m.a0.y + d.y }, { x: m.b0.x + d.x, y: m.b0.y + d.y }], m.fissiP, m.fissiL, o);
        setGuida(r.guida);
        const a = { x: m.a0.x + d.x + r.dx, y: m.a0.y + d.y + r.dy };
        const b = { x: m.b0.x + d.x + r.dx, y: m.b0.y + d.y + r.dy };
        onApplica((p) => modificaLinea(p, m.id, { a, b }), "drag");
      } else {
        const fisso = m.parte === "a" ? m.b0 : m.a0;
        const v0 = m.parte === "a" ? m.a0 : m.b0;
        let voluto = { x: v0.x + dx, y: v0.y + dy };
        let guida: Guida = null;
        if (shift) {
          // Shift: l'estremo scorre solo in orizzontale, in verticale o lungo la linea di prima
          const c = vincolaMovimento({ x: dx, y: dy }, [{ x: m.b0.x - m.a0.x, y: m.b0.y - m.a0.y }]);
          voluto = { x: v0.x + c.delta.x, y: v0.y + c.delta.y };
        } else {
          const r = agganciaPunto(voluto, m.fissiP, m.fissiL, o);
          voluto = r.punto;
          guida = r.guida;
        }
        setGuida(guida);
        void fisso;
        onApplica((p) => modificaLinea(p, m.id, m.parte === "a" ? { a: voluto } : { b: voluto }), "drag");
      }
      return;
    }
    const stanzaAtt = progRef.current.stanze.find((r) => r.id === m.id);
    if (!stanzaAtt) return;
    if (m.k === "punto") {
      let voluto = { x: m.v0.x + (pw.x - m.p0.x), y: m.v0.y + (pw.y - m.p0.y) };
      let r = agganciaPunto(voluto, m.fissiP, m.fissiL, o);
      if (shift) {
        // Shift: solo lungo una direzione (orizzontale, verticale o uno dei due muri); senza agganci ai punti, con la griglia sull'asse
        const c = vincolaMovimento({ x: voluto.x - m.v0.x, y: voluto.y - m.v0.y }, m.dirs);
        voluto = { x: m.v0.x + c.delta.x, y: m.v0.y + c.delta.y };
        const passo = o.griglia;
        if (passo && c.dir.y === 0) voluto = { x: Math.round(voluto.x / passo) * passo, y: voluto.y };
        else if (passo && c.dir.x === 0) voluto = { x: voluto.x, y: Math.round(voluto.y / passo) * passo };
        r = { punto: voluto, guida: null };
      }
      setGuida(r.guida);
      const locale = daMondo(stanzaAtt, r.punto);
      onApplica((p) => spostaPuntoProg(p, m.id, m.i, locale), "drag");
    } else if (m.k === "stanza") {
      let dx = pw.x - m.p0.x;
      let dy = pw.y - m.p0.y;
      if (shift) ({ x: dx, y: dy } = vincolaMovimento({ x: dx, y: dy }).delta);
      const r = shift ? { dx: 0, dy: 0, guida: null } : agganciaStanza(m.vertici0.map((q) => ({ x: q.x + dx, y: q.y + dy })), m.fissiP, m.fissiL, o);
      setGuida(r.guida);
      const origine = { x: m.origine0.x + dx + r.dx, y: m.origine0.y + dy + r.dy };
      onApplica((p) => spostaStanza(p, m.id, origine), "drag");
    } else if (m.k === "lato") {
      let dx = pw.x - m.p0.x;
      let dy = pw.y - m.p0.y;
      if (shift) {
        // Shift: il muro scorre solo lungo la sua perpendicolare o lungo se stesso
        const L = distanza(m.a0, m.b0) || 1;
        const u = { x: (m.b0.x - m.a0.x) / L, y: (m.b0.y - m.a0.y) / L };
        ({ x: dx, y: dy } = vincolaMovimento({ x: dx, y: dy }, [u, { x: -u.y, y: u.x }]).delta);
      }
      const r = shift ? { dx: 0, dy: 0, guida: null } : agganciaStanza([{ x: m.a0.x + dx, y: m.a0.y + dy }, { x: m.b0.x + dx, y: m.b0.y + dy }], m.fissiP, m.fissiL, o);
      setGuida(r.guida);
      const a = daMondo(stanzaAtt, { x: m.a0.x + dx + r.dx, y: m.a0.y + dy + r.dy });
      const b = daMondo(stanzaAtt, { x: m.b0.x + dx + r.dx, y: m.b0.y + dy + r.dy });
      onApplica((p) => spostaPuntoProg(spostaPuntoProg(p, m.id, m.i, a), m.id, (m.i + 1) % stanzaAtt.punti.length, b), "drag");
    } else {
      const loc = daMondo(stanzaAtt, pw);
      onApplica((p) => ({ ...p, stanze: p.stanze.map((r) => (r.id === m.id ? riagganciaApertura(r, m.aid, loc) : r)) }), "drag");
    }
  }

  function fineModifica() {
    // a fine trascinamento: riconosce i muri in comune (spezza i lati, li unisce, separa quelli staccati)
    onApplica((p) => normalizzaMuri(p), "drag");
    setGuida(null);
  }

  // ---- Tocco: selezionare ----
  function tocco(target: Sel) {
    setSel(target);
    setMenu(false);
    if (target && target.t !== "linea") onSeleziona(target.s);
  }

  // ---- Gesti sul canvas ----
  function pos(e: React.PointerEvent) {
    const r = radice.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function giu(e: React.PointerEvent) {
    const p = pos(e);
    setMenuDx(null);
    // clic su una pillola con la quota: si apre la finestra del muro per correggere la misura
    const pillola = (e.target as Element).closest?.("[data-quota]")?.getAttribute("data-quota");
    // clic su «H=…» sotto i metri quadri: si cambia l'altezza della stanza
    const stanzaH = (e.target as Element).closest?.("[data-altezza]")?.getAttribute("data-altezza");
    if (stanzaH && ptrs.current.size === 0 && !lettura) {
      setImpostazioni(false);
      setMenu(false);
      setSel({ t: "stanza", s: stanzaH });
      onSeleziona(stanzaH);
      setModale("altezza");
      return;
    }
    if (pillola && ptrs.current.size === 0 && !lettura) {
      const [sid, ii] = pillola.split("|");
      setImpostazioni(false);
      setMenu(false);
      setSel({ t: "lato", s: sid, i: Number(ii) });
      onSeleziona(sid);
      setModale("linea");
      return;
    }
    ptrs.current.set(e.pointerId, p);
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* ok */
    }
    setImpostazioni(false);
    setMenu(false);
    if (ptrs.current.size >= 2) {
      // due dita: zoom (e pan) sul disegno; un'eventuale modifica in corso si conclude
      if (gesto.current.tipo === "modifica") fineModifica();
      const [a, b] = [...ptrs.current.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      gesto.current = { tipo: "pinch", d0: Math.max(distanza(a, b), 1), k0: vistaRef.current.k, w0: toW(mid.x, mid.y) };
      return;
    }
    gesto.current = { tipo: "attesa", pid: e.pointerId, x0: p.x, y0: p.y, target: colpisci(p.x, p.y, !!lettura) };
  }

  function muovi(e: React.PointerEvent) {
    if (!ptrs.current.has(e.pointerId)) return;
    const p = pos(e);
    ptrs.current.set(e.pointerId, p);
    const g = gesto.current;
    if (g.tipo === "pinch" && ptrs.current.size >= 2) {
      const [a, b] = [...ptrs.current.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const k = Math.min(Math.max((g.k0 * distanza(a, b)) / g.d0, K_MIN), K_MAX);
      setVista({ k, cx: g.w0.x - (mid.x - dimRef.current.w / 2) / k, cy: g.w0.y - (mid.y - dimRef.current.h / 2) / k });
      return;
    }
    if (g.tipo === "attesa" && g.pid === e.pointerId) {
      if (Math.hypot(p.x - g.x0, p.y - g.y0) < 5) return;
      const t = g.target;
      const s = selRef.current;
      const uguale = !!t && !!s && JSON.stringify(t) === JSON.stringify(s);
      if (uguale) {
        const m = lettura ? null : avviaModifica(t!, p.x, p.y);
        if (m) {
          gesto.current = { tipo: "modifica", pid: e.pointerId, m };
          return;
        }
      }
      gesto.current = { tipo: "pan", pid: e.pointerId, x: p.x, y: p.y };
      return;
    }
    if (g.tipo === "pan" && g.pid === e.pointerId) {
      const v = vistaRef.current;
      setVista({ ...v, cx: v.cx - (p.x - g.x) / v.k, cy: v.cy - (p.y - g.y) / v.k });
      gesto.current = { ...g, x: p.x, y: p.y };
      return;
    }
    if (g.tipo === "modifica" && g.pid === e.pointerId) {
      shiftRef.current = e.shiftKey;
      muoviModifica(g.m, p.x, p.y);
    }
  }

  function su(e: React.PointerEvent) {
    if (!ptrs.current.has(e.pointerId)) return;
    const p = pos(e);
    ptrs.current.delete(e.pointerId);
    const g = gesto.current;
    if (g.tipo === "attesa" && g.pid === e.pointerId && e.type === "pointerup") tocco(g.target);
    else if (g.tipo === "modifica" && g.pid === e.pointerId) fineModifica();
    if (ptrs.current.size === 0) gesto.current = { tipo: "nessuno" };
    else if (g.tipo === "pinch") {
      // è rimasto un dito: continua a spostare la vista
      const [id, q] = [...ptrs.current.entries()][0];
      gesto.current = { tipo: "pan", pid: id, x: q.x, y: q.y };
    }
  }

  // Tasti: Esc deseleziona, Canc elimina (non dentro ai campi di testo)
  useEffect(() => {
    function tasto(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) return;
      if (bloccoRef.current) return;
      if (e.key === "Escape") {
        setMenuDx(null);
        setSel(null);
      } else if ((e.key === "Delete" || e.key === "Backspace") && !lettura) {
        elimina();
      }
    }
    window.addEventListener("keydown", tasto);
    return () => window.removeEventListener("keydown", tasto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  // ---- Azioni sulla selezione ----
  const lineaSel = sel?.t === "linea" ? (lineeDi(prog).find((l) => l.id === sel.s) ?? null) : null;
  const stanzaSel: Stanza | null = sel && sel.t !== "linea" ? (prog.stanze.find((s) => s.id === sel.s) ?? null) : null;
  // una selezione che non esiste più (dopo "Annulla") si considera vuota
  const selValida: Sel =
    !sel || !stanzaSel
      ? null
      : sel.t === "punto" || sel.t === "lato"
        ? sel.i < stanzaSel.punti.length
          ? sel
          : null
        : sel.t === "apertura"
          ? stanzaSel.aperture.some((a) => a.id === sel.id)
            ? sel
            : null
          : sel;

  // scegliendo un'altra stanza dal menu a tendina del pannello, anche il disegno la mostra
  useEffect(() => {
    if (sezione !== "stanza" || !prog.corrente) return;
    if (selRef.current?.s !== prog.corrente) setSel({ t: "stanza", s: prog.corrente });
    centraStanza(prog.corrente);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sezione, prog.corrente, dim.w]);

  // dal Riepilogo: chiude il pannello, seleziona la stanza e la porta al centro, ingrandita
  useEffect(() => {
    if (!vaiId || dim.w === 0) return;
    if (!prog.stanze.some((r) => r.id === vaiId)) return; // il piano giusto non è ancora quello mostrato
    setSezione(null);
    setFocus(undefined);
    setMenu(false);
    setSel({ t: "stanza", s: vaiId });
    onSeleziona(vaiId);
    zoomaStanza(vaiId);
    onVaiFatto();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaiId, prog.stanze, dim.w]);

  function elimina() {
    const s = selRef.current;
    if (!s) return;
    if (s.t === "linea") {
      onApplica((p) => eliminaLinea(p, s.s));
      setSel(null);
      return;
    }
    if (s.t === "stanza") {
      onApplica((p) => eliminaStanza(p, s.s));
      setSel(null);
    } else if (s.t === "apertura") {
      onApplica((p) => eliminaApertura(p, s.s, s.id));
      setSel(null);
    } else if (s.t === "punto") {
      onApplica((p) => eliminaAngolo(p, s.s, s.i));
      setSel({ t: "stanza", s: s.s });
    }
  }

  function aggiungiFormaQui(f: Forma) {
    const v = vistaRef.current;
    const nuovo = prog.stanze.length + 1;
    const att = formeAttacca;
    const daPunto = formeDaPunto;
    onApplica((p) => (daPunto ? aggiungiFormaInPunto(p, f, daPunto) : aggiungiForma(p, f, { x: v.cx, y: v.cy }, att ?? undefined)));
    // la stanza appena aggiunta è la "corrente": la si seleziona dopo il rendering
    setTimeout(() => {
      const ultima = progRef.current.stanze[progRef.current.stanze.length - 1];
      if (ultima && progRef.current.stanze.length === nuovo) setSel({ t: "stanza", s: ultima.id });
    }, 0);
    setModale(null);
    setFormeAttacca(null);
    setFormeDaPunto(null);
  }

  // punto di riferimento scelto: posizione nel mondo e normale verso l'interno della stanza
  function puntoRiferimento(s: Stanza, ap: Apertura): { punto: Punto; interno: Punto } | null {
    const w = puntiMondo(s);
    const P = w[ap.lato];
    const Q = w[(ap.lato + 1) % w.length];
    const lun = distanza(s.punti[ap.lato], s.punti[(ap.lato + 1) % w.length]);
    if (!P || !Q || !(lun > 0)) return null;
    const f = ap.posizione / lun;
    const L = distanza(P, Q) || 1;
    return { punto: { x: P.x + (Q.x - P.x) * f, y: P.y + (Q.y - P.y) * f }, interno: interno((Q.x - P.x) / L, (Q.y - P.y) / L, segnoGiro(w)) };
  }

  function muretto_daPunto(s: Stanza, ap: Apertura) {
    const r = puntoRiferimento(s, ap);
    if (!r) return;
    const nuovo = aggiungiLineaDaPunto(progRef.current, r.punto, r.interno);
    onApplica(() => nuovo.prog);
    setSel({ t: "linea", s: nuovo.id });
  }

  function aggiungiMuretto() {
    const v = vistaRef.current;
    const r = aggiungiLinea(progRef.current, { x: v.cx, y: v.cy });
    onApplica(() => r.prog);
    setSel({ t: "linea", s: r.id });
    setModale(null);
    setFormeAttacca(null);
    setFormeDaPunto(null);
    setMenu(false);
  }

  function apriForme(attacca: { stanza: string; lato: number } | null) {
    setFormeDaPunto(null);
    setFormeAttacca(attacca);
    setModale("forme");
    setMenu(false);
  }

  // id dell'apertura appena inserita: al primo "Modifica" i punti preselezionati danno subito le misure
  const [aperturaNuova, setAperturaNuova] = useState<number | null>(null);
  // chiusa la scheda, l'apertura non è più "nuova": riaprendola non si ricalcolano le misure
  useEffect(() => {
    if (modale !== "apertura") setAperturaNuova(null);
  }, [modale]);

  // porta, finestra o foro sul muro scelto (a metà): poi si sistema con "Modifica"
  function aggiungiCostruzione(tipo: TipoApertura) {
    if (selValida?.t !== "lato") return;
    const s = prog.stanze.find((r) => r.id === selValida.s);
    if (!s) return;
    const lun = distanza(s.punti[selValida.i], s.punti[(selValida.i + 1) % s.punti.length]);
    const id = s.aperture.reduce((m, a) => Math.max(m, a.id), 0) + 1;
    onApplica((p) => aggiungiApertura(p, s.id, selValida.i, tipo, lun / 2));
    setSel({ t: "apertura", s: s.id, id });
    setAperturaNuova(id);
  }

  // ---- Numeri nelle unità scelte ----
  const fattore = unita === "mm" ? 1000 : unita === "cm" ? 100 : 1;
  const decimali = unita === "m" ? 3 : unita === "cm" ? 1 : 0;
  const aTesto = (m: number) => String(parseFloat((m * fattore).toFixed(decimali))).replace(".", ",");
  const daTesto = (t: string) => parseFloat(t.replace(",", ".")) / fattore;

  // ---- Disegno ----
  const { w: W, h: H } = dim;
  const v = vista;
  const S = (p: Punto) => toS(p, v);

  // griglia: passo scelto in modo che le righe distino almeno ~16 px
  const passi = [0.05, 0.1, 0.5, 1, 5, 10, 50];
  const passo = passi.find((p) => p * v.k >= 16) ?? 50;
  const grigliaPath = (() => {
    if (!W) return { minori: "", metri: "" };
    const a = toW(0, 0, v);
    const b = toW(W, H, v);
    let minori = "";
    let metri = "";
    for (let x = Math.ceil(a.x / passo) * passo; x <= b.x; x += passo) {
      const px = S({ x, y: 0 }).x.toFixed(1);
      const d = `M${px} 0V${H}`;
      if (Math.abs(x - Math.round(x)) < 1e-6) metri += d;
      else minori += d;
    }
    for (let y = Math.ceil(a.y / passo) * passo; y <= b.y; y += passo) {
      const py = S({ x: 0, y }).y.toFixed(1);
      const d = `M0 ${py}H${W}`;
      if (Math.abs(y - Math.round(y)) < 1e-6) metri += d;
      else minori += d;
    }
    return { minori, metri };
  })();

  const stanzeS = prog.stanze.map((s) => {
    const w = puntiMondo(s).map(S);
    const sel_ = selValida?.s === s.id;
    return { s, w, sgn: segnoGiro(w), centro: centroide(w), sel_, scelta: sel_ && selValida?.t === "stanza" };
  });
  const aperturaSel = (() => {
    if (selValida?.t !== "apertura") return null;
    const r = stanzeS.find((x) => x.s.id === selValida.s);
    const a = r?.s.aperture.find((x) => x.id === selValida.id);
    return r && a ? { s: r.s, a, w: r.w, sgn: r.sgn } : null;
  })();
  // spessore dalla parte scelta (dentro/fuori/centro). Riferimento: la faccia di un muro sottile come gli altri della stanza.
  // "dentro": la faccia esterna resta dov'è per i muri vicini e lo spessore in più va solo verso l'interno ("fuori": al contrario).
  // Lo spostamento (in pixel) è lo stesso per le stanze che condividono il muro.
  const spPx = (id: string) => Math.max(4, spessoreDi(prog, id) * v.k);
  const meta0 = new Map<string, number>(); // mezzo spessore "normale" di ogni muro: il più sottile tra i muri delle stanze che lo usano
  for (const s of prog.stanze) {
    const sottile = Math.min(...s.muri.map(spPx)) / 2;
    for (const id of s.muri) meta0.set(id, Math.min(meta0.get(id) ?? Infinity, sottile));
  }
  const spostaMuro = new Map<string, Punto>();
  for (const { s, w, sgn } of stanzeS) {
    w.forEach((q, i) => {
      const id = s.muri[i];
      if (spostaMuro.has(id)) return;
      const al = allineamentoDi(prog, id);
      const r = w[(i + 1) % w.length];
      const lungPx = distanza(q, r) || 1;
      if (al === "centro") return void spostaMuro.set(id, { x: 0, y: 0 });
      const nIn = interno((r.x - q.x) / lungPx, (r.y - q.y) / lungPx, sgn);
      const d = (spPx(id) / 2 - (meta0.get(id) ?? 0)) * (al === "interno" ? 1 : -1);
      spostaMuro.set(id, { x: nIn.x * d, y: nIn.y * d });
    });
  }
  // porte, finestre e fori di ogni muro (in pixel): servono a lasciare il vuoto nel muro, anche per la stanza accanto
  const varchi = new Map<string, [Punto, Punto][]>();
  for (const { s, w } of stanzeS) {
    for (const a of s.aperture) {
      const P = w[a.lato];
      const Q = w[(a.lato + 1) % w.length];
      if (!P || !Q) continue;
      const [t0, t1] = trattoApertura(a, distanza(s.punti[a.lato], s.punti[(a.lato + 1) % w.length]));
      if (t1 <= t0) continue;
      const id = s.muri[a.lato];
      const lista = varchi.get(id) ?? [];
      lista.push([{ x: P.x + (Q.x - P.x) * t0, y: P.y + (Q.y - P.y) * t0 }, { x: P.x + (Q.x - P.x) * t1, y: P.y + (Q.y - P.y) * t1 }]);
      varchi.set(id, lista);
    }
  }
  // ---- Vista dei materiali: fasce degli ingombri e misure nette (in pixel, poi in metri) ----
  type Retta = { x: number; y: number; ux: number; uy: number };
  const incrocioRette = (A: Retta, B: Retta, ripiego: Punto): Punto => {
    const den = A.ux * B.uy - A.uy * B.ux;
    if (Math.abs(den) < 1e-6) return ripiego;
    const t = ((B.x - A.x) * B.uy - (B.y - A.y) * B.ux) / den;
    return { x: A.x + A.ux * t, y: A.y + A.uy * t };
  };
  // Tratto della faccia di un muro spostata di `d` pixel verso la stanza, tra i muri vicini. Se un muro vicino ha una fascia con priorità
  // più alta di `prioMax`, il tratto si ferma sulla faccia interna di quella fascia (così l'angolo è coperto una volta sola).
  const trattoFaccia = (stanzaId: string, lato: number, d: number, prioMax: number): [Punto, Punto] | null => {
    const r0 = stanzeS.find((x) => x.s.id === stanzaId);
    if (!r0) return null;
    const { s, w, sgn } = r0;
    const n = w.length;
    if (n < 3 || !w[lato]) return null;
    const mezzo = (i: number) => spPx(s.muri[i]) / 2;
    const faccia = (i: number, dd: number): Retta => {
      const a = w[i];
      const b = w[(i + 1) % n];
      const ln = distanza(a, b) || 1;
      const ux = (b.x - a.x) / ln;
      const uy = (b.y - a.y) / ln;
      const nn = interno(ux, uy, sgn);
      const sc = spostaMuro.get(s.muri[i]) ?? { x: 0, y: 0 };
      return { x: a.x + sc.x + nn.x * dd, y: a.y + sc.y + nn.y * dd, ux, uy };
    };
    const extra = (i: number) =>
      Math.max(0, ...(lettura?.sovrapposizioni ?? []).filter((o) => o.stanzaId === stanzaId && o.lato === i && o.priorita < prioMax).map((o) => Math.max(3, o.spessoreM * v.k)));
    const prec = (lato + n - 1) % n;
    const succ = (lato + 1) % n;
    const mia = faccia(lato, d);
    const lung = distanza(w[lato], w[succ]);
    const A = incrocioRette(mia, faccia(prec, mezzo(prec) + extra(prec)), { x: mia.x, y: mia.y });
    const B = incrocioRette(mia, faccia(succ, mezzo(succ) + extra(succ)), { x: mia.x + mia.ux * lung, y: mia.y + mia.uy * lung });
    return [A, B];
  };
  const misureNette: MisureNette = (stanzaId, lato) => {
    const r0 = stanzeS.find((x) => x.s.id === stanzaId);
    const idMuro = r0?.s.muri[lato] as string;
    const spM = r0 ? spessoreDi(prog, idMuro) : 0;
    const d0 = r0 ? spPx(idMuro) / 2 : 0;
    const mio = (lettura?.sovrapposizioni ?? []).filter((o) => o.stanzaId === stanzaId && o.lato === lato).sort((a, b) => a.priorita - b.priorita)[0];
    const lungPx = (d: number, prio: number) => {
      const t = trattoFaccia(stanzaId, lato, d, prio);
      return t ? distanza(t[0], t[1]) / v.k : 0;
    };
    return {
      spessoreMuroM: spM,
      lungM: lungPx(d0, Infinity),
      internaM: mio ? lungPx(d0 + Math.max(3, mio.spessoreM * v.k), mio.priorita) : lungPx(d0, Infinity),
    };
  };
  const vuoto = prog.stanze.length === 0 && lineeDi(prog).length === 0;
  const spessoreSel = selValida?.t === "lato" && stanzaSel ? spessoreDi(prog, stanzaSel.muri[selValida.i]) : 0;

  const iconaStato = stato === "salvato" ? "✓" : stato === "salvo" ? "…" : "!";
  const titoloStato =
    stato === "salvato"
      ? "Salvato online"
      : stato === "salvo"
        ? "Salvataggio in corso…"
        : stato === "errore"
          ? "Non riesco a salvare (connessione?)"
          : "Modificato da un altro dispositivo: apri «Dettagli» per ricaricare";

  // Voci della barra azioni (e del menu col tasto destro, che mostra le stesse voci con il nome per esteso).
  // lab = nome sempre visibile nella barra (la voce principale); sec = nella barra va sotto «⋯».
  type Voce = { n: string; nome: string; onClick: () => void; peric?: boolean; dis?: boolean; sec?: boolean; lab?: boolean };
  type Contesto = { chip?: React.ReactNode; voci: Voce[]; testo?: React.ReactNode };

  function barraContesto(): Contesto | null {
    if (lineaSel) {
      const lun = distanza(lineaSel.a, lineaSel.b);
      return {
        chip: (
          <span className="ed-chip">
            Muretto{lineaSel.bloccata ? " 🔒" : ""}
            <small>{fmtMetri(lun)}</small>
          </span>
        ),
        voci: [
          { n: "modifica", nome: "Modifica", lab: true, onClick: () => setModale("muretto") },
          { n: lineaSel.bloccata ? "sblocca" : "blocca", nome: lineaSel.bloccata ? "Sblocca" : "Blocca", onClick: () => onApplica((p) => modificaLinea(p, lineaSel.id, { bloccata: !lineaSel.bloccata || undefined })) },
          { n: "duplica", nome: "Clona", onClick: () => { const r = clonaLinea(progRef.current, lineaSel.id); onApplica(() => r.prog); setSel({ t: "linea", s: r.id }); } },
          { n: "elimina", nome: "Elimina", peric: true, onClick: elimina },
        ],
      };
    }
    if (!selValida || !stanzaSel) return null;
    const s = stanzaSel;
    if (selValida.t === "stanza") {
      if (confermaElimina)
        return {
          testo: <span className="ed-testo">Eliminare «{s.nome.trim() || "Stanza"}»?</span>,
          voci: [
            { n: "elimina", nome: "Sì, elimina", peric: true, lab: true, onClick: elimina },
            { n: "chiudi", nome: "No", lab: true, onClick: () => setConfermaElimina(false) },
          ],
        };
      return {
        chip: (
          <span className="ed-chip">
            {numeri[s.id] ? `${numeri[s.id]} · ` : ""}{s.nome.trim() || "Stanza"}{s.bloccata ? " 🔒" : ""}
            <small>{fmtMq(area(s.punti))}{s.stati.some((x) => x === "verificata") ? " · 🔒 lati verificati" : ""}</small>
          </span>
        ),
        voci: [
          { n: "modifica", nome: "Modifica", lab: true, onClick: () => setModale("stanza") },
          { n: "misure", nome: "Altezza", onClick: () => setModale("altezza") },
          { n: "misure", nome: "Misure", onClick: () => { setFocus("misure"); setSezione("stanza"); } },
          { n: "porta", nome: "Porte e finestre", onClick: () => { setFocus("aperture"); setSezione("stanza"); } },
          { n: s.bloccata ? "sblocca" : "blocca", nome: s.bloccata ? "Sblocca" : "Blocca", onClick: () => onApplica((p) => ({ ...p, stanze: p.stanze.map((r) => (r.id === s.id ? { ...r, bloccata: !r.bloccata || undefined } : r)) })) },
          { n: "duplica", nome: "Duplica", sec: true, onClick: () => onApplica((p) => duplicaStanza(p, s.id)) },
          { n: "elimina", nome: "Elimina", sec: true, peric: true, onClick: () => setConfermaElimina(true) },
        ],
      };
    }
    if (selValida.t === "punto") {
      return {
        chip: (
          <span className="ed-chip">
            Angolo {selValida.i + 1}{puntoBloccato(s, selValida.i) ? " 🔒" : ""}
            <small>{puntoBloccato(s, selValida.i) ? "lato verificato" : "trascinalo"} · H {fmtMetri(altezzeAngoliDi(s)[selValida.i])}</small>
          </span>
        ),
        voci: [
          { n: "misure", nome: "Altezza", lab: true, onClick: () => setModale("altezzaAngolo") },
          { n: "traccia", nome: "Traccia", lab: true, onClick: () => { const pt = puntiMondo(s)[selValida.i]; if (pt) { setTracciaDa({ punto: pt, nome: `l'angolo ${selValida.i + 1}` }); setModale("traccia"); } } },
          { n: "elimina", nome: "Elimina angolo", peric: true, dis: s.punti.length <= 3 || puntoBloccato(s, selValida.i), onClick: elimina },
        ],
      };
    }
    if (selValida.t === "lato") {
      const i = selValida.i;
      const lun = distanza(s.punti[i], s.punti[(i + 1) % s.punti.length]);
      const bloccatoLato = !!progRef.current.muri.find((m) => m.id === s.muri[i])?.bloccato;
      return {
        chip: (
          <span className="ed-chip">
            Muro {i + 1}{bloccatoLato || s.stati[i] === "verificata" ? " 🔒" : ""}
            <small>{fmtMetri(lun)}</small>
          </span>
        ),
        voci: [
          { n: "modifica", nome: "Modifica", lab: true, onClick: () => setModale("linea") },
          { n: "porta", nome: "Apertura", onClick: () => { aggiungiCostruzione("porta"); setModale("apertura"); } },
          { n: "punto", nome: "Punto di riferimento", onClick: () => { aggiungiCostruzione("riferimento"); setModale("apertura"); } },
          { n: bloccatoLato ? "sblocca" : "blocca", nome: bloccatoLato ? "Sblocca" : "Blocca", onClick: () => onApplica((p) => ({ ...p, muri: p.muri.map((m) => (m.id === s.muri[i] ? { ...m, bloccato: !m.bloccato || undefined } : m)) })) },
          { n: "angolo", nome: "Aggiungi angolo", sec: true, onClick: () => onApplica((p) => dividiLatoProg(p, s.id, i)) },
          { n: "stanza", nome: "Stanza accanto", sec: true, onClick: () => apriForme({ stanza: s.id, lato: i }) },
          { n: "camera", nome: "Punti mancanti", sec: true, onClick: () => onCompletaLato(s.id, i) },
          { n: "duplica", nome: "Clona muro", sec: true, onClick: () => { const r = clonaMuroComeMuretto(progRef.current, s.id, i); if (r) { onApplica(() => r.prog); setSel({ t: "linea", s: r.id }); } } },
        ],
      };
    }
    if (selValida.t !== "apertura") return null;
    const ap = s.aperture.find((a) => a.id === selValida.id);
    if (!ap) return null;
    const sigla = sigle(s.aperture)[ap.id];
    const rif = ap.tipo === "riferimento";
    return {
      chip: (
        <span className="ed-chip">
          {NOME_APERTURA[ap.tipo]} {sigla}
          <small>{rif ? (ap.altezza ? `alto ${fmtMetri(ap.altezza)}` : "riferimento") : fmtMetri(ap.larghezza)}</small>
        </span>
      ),
      voci: [
        { n: "modifica", nome: "Modifica", lab: true, onClick: () => setModale("apertura") },
        ...(rif
          ? [
              { n: "traccia", nome: "Traccia", onClick: () => { const r = puntoRiferimento(s, ap); if (r) { setTracciaDa({ punto: r.punto, nome: "questo punto di riferimento" }); setModale("traccia"); } } },
              { n: "stanza", nome: "Stanza da qui", onClick: () => { const r = puntoRiferimento(s, ap); if (r) { setFormeDaPunto(r.punto); setFormeAttacca(null); setModale("forme"); } } },
              { n: "muretto", nome: "Muretto da qui", onClick: () => muretto_daPunto(s, ap) },
            ]
          : []),
        { n: "elimina", nome: "Elimina", peric: true, onClick: elimina },
      ],
    };
  }

  // La barra: nome e misura, la voce principale con il testo, le altre solo icona (il nome compare passando sopra), le secondarie sotto «⋯»
  function BarraVoci({ c }: { c: Contesto }) {
    const dirette = c.voci.filter((x) => !x.sec);
    const altre = c.voci.filter((x) => x.sec);
    return (
      <>
        {c.chip}
        {c.testo}
        {dirette.map((x) => (
          <button key={x.nome} type="button" className={`ed-ib${x.lab ? " ed-ib-lab" : ""}${x.peric ? " ed-peric" : ""}`} onClick={x.onClick} disabled={x.dis} aria-label={x.nome} title={x.nome}>
            <Ico n={x.n} />
            {x.lab && <span>{x.nome}</span>}
          </button>
        ))}
        {altre.length > 0 && (
          <button type="button" className={`ed-ib${altroAperto ? " ed-ib-on" : ""}`} onClick={() => setAltroAperto((o) => !o)} aria-label="Altre azioni" aria-expanded={altroAperto} title="Altre azioni">
            <Ico n="altro" />
          </button>
        )}
      </>
    );
  }
  // Menu col tasto destro: stesse voci, in colonna e con il nome
  function ElencoVoci({ c }: { c: Contesto }) {
    return (
      <>
        {c.chip}
        {c.testo}
        {c.voci.map((x) => (
          <button key={x.nome} type="button" className={x.peric ? "ed-ib ed-ib-riga ed-peric" : "ed-ib ed-ib-riga"} onClick={x.onClick} disabled={x.dis}>
            <Ico n={x.n} size={20} />
            <span>{x.nome}</span>
          </button>
        ))}
      </>
    );
  }

  const contesto = barraContesto();
  const vociAltre = contesto ? contesto.voci.filter((x) => x.sec) : [];

  // Desktop: il tasto destro sul disegno apre, sotto il cursore, le stesse azioni della barra in alto
  function menuTastoDestro(e: React.MouseEvent) {
    e.preventDefault();
    if (lettura) return;
    if (!window.matchMedia("(pointer: fine)").matches) return; // sul telefono il tocco lungo non fa nulla
    if ((e.target as HTMLElement).closest(".ed-ctx, .ed-altro, .ed-top, .ed-pannello, .ed-modale, .ed-menu, .ed-menu-dx")) return;
    if (bloccoRef.current || sezione) return;
    const r = radice.current!.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const target = colpisci(x, y);
    setMenu(false);
    setImpostazioni(false);
    if (!target) {
      setMenuDx(null);
      return;
    }
    tocco(target);
    setMenuDx({ x, y });
  }

  // il selettore del piano (fuori da qui) si nasconde quando c'è un pannello o una finestra aperta
  const overlayAperto = !!sezione || !!modale;
  useEffect(() => {
    onOverlay?.(overlayAperto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayAperto]);

  return (
    <div ref={radice} className={sezione ? "ed-root ed-diviso" : "ed-root"} onContextMenu={menuTastoDestro}>
      <svg
        ref={svgRef}
        className="ed-svg"
        width={W}
        height={H}
        onPointerDown={giu}
        onPointerMove={muovi}
        onPointerUp={su}
        onPointerCancel={su}
        role="img"
        aria-label="Pianta: trascina per spostare la vista, pizzica per ingrandire, tocca un angolo o un muro per selezionarlo"
      >
        <defs>
          <pattern id="tratteggio-muro" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="#8a9ae6" strokeWidth="1.6" opacity="0.55" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill={SFONDO} />
        <path d={grigliaPath.minori} stroke="#0f1630" strokeWidth={1} fill="none" />
        <path d={grigliaPath.metri} stroke="#19224a" strokeWidth={1} fill="none" />

        {/* 0) il piano sotto, in trasparenza (solo da guardare) */}
        {fantasma && (
          <g style={{ pointerEvents: "none" }} opacity={0.4}>
            {fantasma.stanze.map((ps, i) => (
              <polygon key={`g${i}`} points={ps.map((q) => { const t = S(q); return `${t.x},${t.y}`; }).join(" ")} fill="#5b8def22" stroke="#8fb4ff" strokeWidth={2} strokeDasharray="6 4" strokeLinejoin="round" />
            ))}
            {fantasma.linee.map(([a, b], i) => {
              const A = S(a);
              const B = S(b);
              return <line key={`gl${i}`} x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="#8fb4ff" strokeWidth={3} strokeDasharray="6 4" />;
            })}
          </g>
        )}

        {/* 1) pavimenti */}
        {stanzeS.map(({ s, w, scelta }) => (
          <polygon key={`f${s.id}`} points={w.map((q) => `${q.x},${q.y}`).join(" ")} fill={scelta ? FLOOR_SEL : FLOOR} />
        ))}

        {/* 2) muri pieni, in scala: negli angoli i bordi dei muri si incontrano (niente sbordi); dove c'è una porta, una finestra o un foro il muro è interrotto */}
        {/* tre passate: contorno scuro, riempimento, tratteggio sottile (così i giunti tra muri restano puliti) */}
        {([0, 1, 2] as const).map((passo) => (
        <g key={`pm${passo}`}>
        {stanzeS.map(({ s, w, sgn }) => {
          const muriPx: MuroPx[] = w.map((q, i) => ({
            a: q,
            b: w[(i + 1) % w.length],
            spessore: Math.max(4, spessoreDi(prog, s.muri[i]) * v.k),
            scarto: spostaMuro.get(s.muri[i]) ?? { x: 0, y: 0 },
          }));
          const angoli = angoliMuri(muriPx, sgn);
          return (
            <g key={`m${passo}${s.id}`} style={{ pointerEvents: "none" }}>
              {w.map((q, i) => {
                const r = w[(i + 1) % w.length];
                const idMuro = s.muri[i];
                const m = muriPx[i];
                const evid = selValida?.t === "lato" && selValida.s === s.id && selValida.i === i;
                const lungPx = distanza(q, r) || 1;
                const ux = (r.x - q.x) / lungPx;
                const uy = (r.y - q.y) / lungPx;
                // intervalli (0..1 sul muro) occupati dalle aperture di QUALSIASI stanza che usa questo muro
                const vuoti = (varchi.get(idMuro) ?? [])
                  .map(([a, b]) => {
                    const t = (p: Punto) => ((p.x - q.x) * ux + (p.y - q.y) * uy) / lungPx;
                    return [Math.min(Math.max(Math.min(t(a), t(b)), 0), 1), Math.min(Math.max(Math.max(t(a), t(b)), 0), 1)] as [number, number];
                  })
                  .filter(([a, b]) => b > a)
                  .sort((x, y) => x[0] - y[0]);
                const pezzi: [number, number][] = [];
                let da = 0;
                for (const [a, b] of vuoti) {
                  if (a > da) pezzi.push([da, a]);
                  da = Math.max(da, b);
                }
                if (da < 1) pezzi.push([da, 1]);
                return (
                  <g key={i}>
                    {evid && passo === 0 && (
                      <line x1={q.x + m.scarto.x} y1={q.y + m.scarto.y} x2={r.x + m.scarto.x} y2={r.y + m.scarto.y} stroke={VERDE} strokeWidth={m.spessore + 9} strokeLinecap="round" opacity={0.85} />
                    )}
                    {pezzi.map(([a, b], j) => {
                      const pts = poligonoTratto(m, angoli[i], sgn, a, b).map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
                      if (passo === 0) return <polygon key={j} points={pts} fill={CONTORNO_MURO} stroke={CONTORNO_MURO} strokeWidth={3.2} strokeLinejoin="round" />;
                      if (passo === 1) return <polygon key={j} points={pts} fill={MURO} stroke={MURO} strokeWidth={0.8} strokeLinejoin="miter" />;
                      return m.spessore >= 7 ? <polygon key={j} points={pts} fill="url(#tratteggio-muro)" /> : null;
                    })}
                  </g>
                );
              })}
            </g>
          );
        })}
        </g>
        ))}

        {/* 2b) muretti (linee singole) */}
        {lineeDi(prog).map((l) => {
          const a = S(l.a);
          const b = S(l.b);
          const L = distanza(a, b) || 1;
          const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
          const sp = Math.max(4, l.spessore * v.k);
          const n = { x: -u.y * (sp / 2), y: u.x * (sp / 2) };
          const evid = lineaSel?.id === l.id;
          const pts = [
            { x: a.x + n.x, y: a.y + n.y },
            { x: b.x + n.x, y: b.y + n.y },
            { x: b.x - n.x, y: b.y - n.y },
            { x: a.x - n.x, y: a.y - n.y },
          ];
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
          if (ang > 90 || ang <= -90) ang += 180;
          return (
            <g key={`l${l.id}`} style={{ pointerEvents: "none" }}>
              {evid && <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={VERDE} strokeWidth={sp + 9} strokeLinecap="round" opacity={0.85} />}
              <polygon points={pts.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(" ")} fill={CONTORNO_MURO} stroke={CONTORNO_MURO} strokeWidth={3.2} strokeLinejoin="round" />
              <polygon points={pts.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(" ")} fill={MURO} stroke={MURO} strokeWidth={0.8} />
              {sp >= 7 && <polygon points={pts.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(" ")} fill="url(#tratteggio-muro)" />}
              {evid && (
                <>
                  {(["a", "b"] as const).map((k) => {
                    const q = k === "a" ? a : b;
                    const scelto = lineaSel && sel?.t === "linea" && sel.p === k;
                    return (
                      <g key={k}>
                        {scelto && <circle cx={q.x} cy={q.y} r={13} fill="none" stroke={VERDE} strokeWidth={2.5} />}
                        <circle cx={q.x} cy={q.y} r={scelto ? 7 : 5.5} fill={scelto ? VERDE : "#8f7df5"} stroke={SFONDO} strokeWidth={2} />
                      </g>
                    );
                  })}
                  {L > 60 && (
                    <text x={mid.x - u.y * (sp / 2 + 14)} y={mid.y + u.x * (sp / 2 + 14)} transform={`rotate(${ang} ${mid.x - u.y * (sp / 2 + 14)} ${mid.y + u.x * (sp / 2 + 14)})`} textAnchor="middle" dominantBaseline="middle" fontSize={12} fontWeight={600} fill="#e9ecfa" stroke={SFONDO} strokeWidth={3} paintOrder="stroke">
                      {fmtMetri(distanza(l.a, l.b))}
                    </text>
                  )}
                </>
              )}
            </g>
          );
        })}

        {/* 3) porte, finestre e fori: dopo tutti i muri, così il varco su un muro in comune non viene richiuso dalla stanza accanto */}
        {stanzeS.map(({ s, w, sgn, scelta }) => {
          const sig = sigle(s.aperture);
          return (
            <g key={`a${s.id}`} style={{ pointerEvents: "none" }}>
              {s.aperture.map((a) => {
                const P = w[a.lato];
                const Q = w[(a.lato + 1) % w.length];
                if (!P || !Q) return null;
                const lun = distanza(s.punti[a.lato], s.punti[(a.lato + 1) % w.length]);
                const [t0, t1] = trattoApertura(a, lun);
                if (a.tipo === "riferimento") {
                  // punto intermedio: un rombo sul muro con la sigla; non interrompe il muro
                  const cx = P.x + (Q.x - P.x) * t0 + (spostaMuro.get(s.muri[a.lato])?.x ?? 0);
                  const cy = P.y + (Q.y - P.y) * t0 + (spostaMuro.get(s.muri[a.lato])?.y ?? 0);
                  const sel_ = selValida?.t === "apertura" && selValida.s === s.id && selValida.id === a.id;
                  const rr = sel_ ? 7.5 : 6;
                  const ln = Math.hypot(Q.x - P.x, Q.y - P.y) || 1;
                  const nn = interno((Q.x - P.x) / ln, (Q.y - P.y) / ln, sgn);
                  return (
                    <g key={a.id}>
                      {sel_ && <circle cx={cx} cy={cy} r={13} fill="none" stroke={VERDE} strokeWidth={2.5} />}
                      <path d={`M${cx} ${cy - rr}L${cx + rr} ${cy}L${cx} ${cy + rr}L${cx - rr} ${cy}Z`} fill={sel_ ? VERDE : "#ffd166"} stroke={SFONDO} strokeWidth={1.5} />
                      <text x={cx + nn.x * 18} y={cy + nn.y * 18} textAnchor="middle" dominantBaseline="middle" fontSize={11} fontWeight={700} fill="#ffd166">
                        {sig[a.id]}
                      </text>
                    </g>
                  );
                }
                if (t1 <= t0) return null;
                const x0 = P.x + (Q.x - P.x) * t0;
                const y0 = P.y + (Q.y - P.y) * t0;
                const x1 = P.x + (Q.x - P.x) * t1;
                const y1 = P.y + (Q.y - P.y) * t1;
                const mx = (x0 + x1) / 2;
                const my = (y0 + y1) / 2;
                const ww = Math.hypot(x1 - x0, y1 - y0);
                const ux = (x1 - x0) / (ww || 1);
                const uy = (y1 - y0) / (ww || 1);
                const n = interno(ux, uy, sgn);
                const spMuro = Math.max(4, spessoreDi(prog, s.muri[a.lato]) * v.k);
                const evid = selValida?.t === "apertura" && selValida.s === s.id && selValida.id === a.id;
                const colore = a.tipo === "porta" ? "#ffb454" : a.tipo === "passaggio" ? "#c78bff" : "#5ce1e6";
                return (
                  <g key={a.id} transform={`translate(${spostaMuro.get(s.muri[a.lato])?.x ?? 0} ${spostaMuro.get(s.muri[a.lato])?.y ?? 0})`}>
                    {evid && <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={VERDE} strokeWidth={spMuro + 12} strokeLinecap="round" opacity={0.85} />}
                    {/* stipiti: il muro si ferma ai due lati dell'apertura */}
                    <line x1={x0 - n.x * (spMuro / 2)} y1={y0 - n.y * (spMuro / 2)} x2={x0 + n.x * (spMuro / 2)} y2={y0 + n.y * (spMuro / 2)} stroke={MURO} strokeWidth={2} />
                    <line x1={x1 - n.x * (spMuro / 2)} y1={y1 - n.y * (spMuro / 2)} x2={x1 + n.x * (spMuro / 2)} y2={y1 + n.y * (spMuro / 2)} stroke={MURO} strokeWidth={2} />
                    {a.tipo === "porta" && (() => {
                      // cerniera (sinistra/destra guardando il muro da dentro) e verso di apertura
                      const cerniereAllInizio = ((a.cerniera ?? "sinistra") === "sinistra") === (sgn > 0);
                      const d = (a.verso ?? "interno") === "interno" ? n : { x: -n.x, y: -n.y };
                      const H = cerniereAllInizio ? { x: x0, y: y0 } : { x: x1, y: y1 };
                      const F = cerniereAllInizio ? { x: x1, y: y1 } : { x: x0, y: y0 };
                      const tip = { x: H.x + d.x * ww, y: H.y + d.y * ww };
                      const sweep = (F.x - H.x) * (tip.y - H.y) - (F.y - H.y) * (tip.x - H.x) > 0 ? 1 : 0;
                      const sp = Math.max(3, spMuro * 0.28); // spessore dell'anta
                      const nx = (tip.y - H.y) / (ww || 1); // perpendicolare all'anta
                      const ny = -(tip.x - H.x) / (ww || 1);
                      const anta = [
                        [H.x + nx * sp / 2, H.y + ny * sp / 2],
                        [tip.x + nx * sp / 2, tip.y + ny * sp / 2],
                        [tip.x - nx * sp / 2, tip.y - ny * sp / 2],
                        [H.x - nx * sp / 2, H.y - ny * sp / 2],
                      ].map(([x, y]) => `${x},${y}`).join(" ");
                      return (
                        <>
                          {/* soglia: il tratto di muro aperto resta pulito */}
                          <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={colore} strokeWidth={1} opacity={0.55} />
                          {/* spicchio che l'anta spazza aprendosi, poi arco e anta piena */}
                          <path d={`M ${H.x} ${H.y} L ${F.x} ${F.y} A ${ww} ${ww} 0 0 ${sweep} ${tip.x} ${tip.y} Z`} fill={colore} opacity={0.12} />
                          <path d={`M ${F.x} ${F.y} A ${ww} ${ww} 0 0 ${sweep} ${tip.x} ${tip.y}`} fill="none" stroke={colore} strokeWidth={1.2} opacity={0.85} />
                          <polygon points={anta} fill={colore} stroke={SFONDO} strokeWidth={0.8} strokeLinejoin="round" />
                          <circle cx={H.x} cy={H.y} r={Math.max(2, sp * 0.7)} fill={SFONDO} stroke={colore} strokeWidth={1.2} />
                        </>
                      );
                    })()}
                    {a.tipo === "finestra" && (() => {
                      // vetrata: due vetri sottili dentro il muro, riquadro chiaro e cornice ai lati
                      const sp = Math.max(spMuro, 9);
                      const h = sp / 2;
                      const q = (x: number, y: number, k: number) => `${x + n.x * k},${y + n.y * k}`;
                      return (
                        <>
                          <polygon points={`${q(x0, y0, -h)} ${q(x1, y1, -h)} ${q(x1, y1, h)} ${q(x0, y0, h)}`} fill={colore} opacity={0.16} />
                          <line x1={x0 + n.x * h} y1={y0 + n.y * h} x2={x1 + n.x * h} y2={y1 + n.y * h} stroke={colore} strokeWidth={1.6} />
                          <line x1={x0 - n.x * h} y1={y0 - n.y * h} x2={x1 - n.x * h} y2={y1 - n.y * h} stroke={colore} strokeWidth={1.6} />
                          <line x1={x0 + n.x * h * 0.25} y1={y0 + n.y * h * 0.25} x2={x1 + n.x * h * 0.25} y2={y1 + n.y * h * 0.25} stroke={colore} strokeWidth={1.1} />
                          <line x1={x0 - n.x * h * 0.25} y1={y0 - n.y * h * 0.25} x2={x1 - n.x * h * 0.25} y2={y1 - n.y * h * 0.25} stroke={colore} strokeWidth={1.1} />
                          <line x1={x0 - n.x * h} y1={y0 - n.y * h} x2={x0 + n.x * h} y2={y0 + n.y * h} stroke={colore} strokeWidth={2} />
                          <line x1={x1 - n.x * h} y1={y1 - n.y * h} x2={x1 + n.x * h} y2={y1 + n.y * h} stroke={colore} strokeWidth={2} />
                        </>
                      );
                    })()}
                    {a.tipo === "passaggio" && (
                      <>
                        {/* il vuoto: si cancella ogni traccia del muro e si disegna un varco ben visibile (fascia + soglia tratteggiata sui due lati del muro) */}
                        <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={SFONDO} strokeWidth={spMuro + 8} strokeLinecap="butt" />
                        <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={colore} strokeWidth={spMuro} strokeLinecap="butt" opacity={0.18} />
                        <line x1={x0 + n.x * (spMuro / 2)} y1={y0 + n.y * (spMuro / 2)} x2={x1 + n.x * (spMuro / 2)} y2={y1 + n.y * (spMuro / 2)} stroke={colore} strokeWidth={2} strokeDasharray="6 4" />
                        <line x1={x0 - n.x * (spMuro / 2)} y1={y0 - n.y * (spMuro / 2)} x2={x1 - n.x * (spMuro / 2)} y2={y1 - n.y * (spMuro / 2)} stroke={colore} strokeWidth={2} strokeDasharray="6 4" />
                        <line x1={x0 - n.x * (spMuro / 2 + 3)} y1={y0 - n.y * (spMuro / 2 + 3)} x2={x0 + n.x * (spMuro / 2 + 3)} y2={y0 + n.y * (spMuro / 2 + 3)} stroke={colore} strokeWidth={3} />
                        <line x1={x1 - n.x * (spMuro / 2 + 3)} y1={y1 - n.y * (spMuro / 2 + 3)} x2={x1 + n.x * (spMuro / 2 + 3)} y2={y1 + n.y * (spMuro / 2 + 3)} stroke={colore} strokeWidth={3} />
                      </>
                    )}
                    {ww > 16 && (
                      <text x={mx + n.x * 18} y={my + n.y * 18} textAnchor="middle" dominantBaseline="middle" fontSize={11} fontWeight={700} fill={colore} letterSpacing={1}>
                        {sig[a.id]}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* 3b) solo nella vista dei materiali: ingombro delle contropareti, in scala, dalla faccia interna del muro verso la stanza */}
        {lettura?.sovrapposizioni?.map((o) => {
          const r0 = stanzeS.find((x) => x.s.id === o.stanzaId);
          if (!r0) return null;
          const d0 = spPx(r0.s.muri[o.lato]) / 2;
          const d1 = d0 + Math.max(3, o.spessoreM * v.k);
          const t0 = trattoFaccia(o.stanzaId, o.lato, d0, o.priorita);
          const t1 = trattoFaccia(o.stanzaId, o.lato, d1, o.priorita);
          if (!t0 || !t1) return null;
          const pt = (p: Punto) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
          return (
            <polygon
              key={`ing${o.id}`}
              points={`${pt(t0[0])} ${pt(t0[1])} ${pt(t1[1])} ${pt(t1[0])}`}
              fill={o.colore}
              fillOpacity={0.55}
              stroke={o.colore}
              strokeWidth={1.6}
              style={{ pointerEvents: "none" }}
            />
          );
        })}

        {/* 4) nomi, aree, quote, numeri e maniglie degli angoli */}
        {stanzeS.map(({ s, w, sgn, centro, sel_ }) => {
          // Quanto spazio ha la stanza sullo schermo: se non basta per nome e metratura si vede solo il numero (come nel Riepilogo)
          const lw_ = Math.max(...w.map((p) => p.x)) - Math.min(...w.map((p) => p.x));
          const lh_ = Math.max(...w.map((p) => p.y)) - Math.min(...w.map((p) => p.y));
          const num = numeri[s.id];
          const nome = (s.nome.trim() || "Stanza").toUpperCase();
          const larghNome = (nome.length + (num ? String(num).length + 3 : 0)) * 12.5 + 12;
          const completa = lw_ >= Math.max(larghNome, 84) && lh_ >= 64;
          const soloNumero = !completa && num !== undefined && Math.min(lw_, lh_) >= 26;
          return (
          <g key={`t${s.id}`} style={{ pointerEvents: "none" }}>
            {completa && (
              <>
                <text x={centro.x} y={centro.y - 10} textAnchor="middle" dominantBaseline="middle" fontSize={13} fontWeight={300} letterSpacing={4} fill="#b4a8ff">
                  {num ? `${num} · ` : ""}{nome}{s.bloccata ? " 🔒" : ""}
                </text>
                <text x={centro.x} y={centro.y + 12} textAnchor="middle" dominantBaseline="middle" fontSize={17} fontWeight={600} fill="#e9ecfa">
                  {fmtMq(area(s.punti))}
                </text>
                {/* altezza delle pareti: si tocca per cambiarla (come le quote dei muri) */}
                <text
                  x={centro.x}
                  y={centro.y + 32}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={13}
                  fontWeight={600}
                  fill="#8fd4ff"
                  data-altezza={s.id}
                  style={{ pointerEvents: lettura ? "none" : "auto", cursor: lettura ? undefined : "pointer" }}
                >
                  {(() => {
                    const hh = altezzeAngoliDi(s);
                    const mn = Math.min(...hh);
                    const mx = Math.max(...hh);
                    return Math.abs(mx - mn) < 1e-6 ? `H=${fmtMetri(mn)}` : `H=${fmtMetri(mn)} – ${fmtMetri(mx)}`;
                  })()}
                  {lettura ? "" : " ✎"}
                </text>
                {/* altezza di ogni angolo, quando il soffitto non è uniforme (stanza scelta) */}
                {sel_ && s.altezzeAngoli && s.altezzeAngoli.length === w.length && w.map((q, i) => (
                  <text key={`ha${i}`} x={q.x + (centro.x - q.x) * 0.18} y={q.y + (centro.y - q.y) * 0.18} textAnchor="middle" dominantBaseline="middle" fontSize={11} fontWeight={700} fill="#ffd479">
                    {fmtMetri(s.altezzeAngoli![i])}
                  </text>
                ))}
              </>
            )}
            {soloNumero && (
              <>
                <circle cx={centro.x} cy={centro.y} r={Math.min(15, Math.max(10, Math.min(lw_, lh_) / 3))} fill={sel_ ? "#7a6bff" : "#2a3160"} stroke="#b4a8ff" strokeWidth={1.5} />
                <text x={centro.x} y={centro.y + 0.5} textAnchor="middle" dominantBaseline="middle" fontSize={num! > 99 ? 10 : 13} fontWeight={700} fill="#fff">
                  {num}
                </text>
              </>
            )}
            {/* quote dei lati: linea di quota con tacche e etichetta bianca (Spento / Selezionato / Tutto) */}
            {w.map((q, i) => {
              const r = w[(i + 1) % w.length];
              const idMuro = s.muri[i];
              const evid = selValida?.t === "lato" && selValida.s === s.id && selValida.i === i;
              const lato = latoQuota[idMuro] ?? "fuori";
              const condivisoConPrima = prog.stanze.findIndex((x) => x.id !== s.id && x.muri.includes(idMuro)) >= 0 && prog.stanze.findIndex((x) => x.muri.includes(idMuro)) !== prog.stanze.findIndex((x) => x.id === s.id);
              const visibile = evid || (lato !== "nascosta" && (modoQuote === "tutto" ? !condivisoConPrima : modoQuote === "selezionato" ? sel_ : false));
              if (!visibile) return null;
              const lungPx = distanza(q, r);
              if (lungPx < 36) return null;
              const ux = (r.x - q.x) / lungPx;
              const uy = (r.y - q.y) / lungPx;
              const nIn = interno(ux, uy, sgn);
              const nn = lato === "dentro" ? nIn : { x: -nIn.x, y: -nIn.y };
              const sp = Math.max(4, spessoreDi(prog, idMuro) * v.k);
              const off = sp / 2 + 20;
              const A = { x: q.x + nn.x * off, y: q.y + nn.y * off };
              const B = { x: r.x + nn.x * off, y: r.y + nn.y * off };
              const M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
              const testo = `${fmtMetri(distanza(s.punti[i], s.punti[(i + 1) % s.punti.length]))}${evid && !lettura ? " ✎" : ""}`;
              const lw = testo.length * 7.2 + 16;
              let ang = (Math.atan2(r.y - q.y, r.x - q.x) * 180) / Math.PI;
              if (ang > 90 || ang <= -90) ang += 180;
              const grigio = "#8791b8";
              const tick = (P: Punto) => {
                const dx = ((ux + nn.x) / Math.SQRT2) * 4.5;
                const dy = ((uy + nn.y) / Math.SQRT2) * 4.5;
                return <line x1={P.x - dx} y1={P.y - dy} x2={P.x + dx} y2={P.y + dy} stroke={grigio} strokeWidth={1.3} />;
              };
              return (
                <g key={`q${i}`}>
                  <line x1={q.x + nn.x * (sp / 2 + 3)} y1={q.y + nn.y * (sp / 2 + 3)} x2={A.x + nn.x * 5} y2={A.y + nn.y * 5} stroke={grigio} strokeWidth={1} />
                  <line x1={r.x + nn.x * (sp / 2 + 3)} y1={r.y + nn.y * (sp / 2 + 3)} x2={B.x + nn.x * 5} y2={B.y + nn.y * 5} stroke={grigio} strokeWidth={1} />
                  <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={evid ? VERDE : grigio} strokeWidth={evid ? 1.8 : 1.2} />
                  {tick(A)}
                  {tick(B)}
                  {lungPx > lw + 10 && (
                    <g transform={`rotate(${ang} ${M.x} ${M.y})`}>
                      <rect data-quota={`${s.id}|${i}`} style={{ pointerEvents: "auto", cursor: "pointer" }} x={M.x - lw / 2} y={M.y - 11} width={lw} height={22} rx={11} fill={evid ? "#e3fbee" : "#f4f6ff"} stroke={evid ? VERDE : "#aeb6d6"} strokeWidth={evid ? 2 : 1} />
                      <text x={M.x} y={M.y + 0.5} textAnchor="middle" dominantBaseline="middle" fontSize={12.5} fontWeight={600} fill={evid ? "#0d6b45" : "#1b2140"}>
                        {testo}
                      </text>
                      {/* vista materiali: spessore del muro e misura netta della faccia finita, solo se c'è spazio */}
                      {lettura && lungPx > 190 && (() => {
                        const m = misureNette(s.id, i);
                        // sotto la quota, ma sempre dal lato lontano dal muro (nel riferimento ruotato della scritta)
                        const rad = (ang * Math.PI) / 180;
                        const sotto = -Math.sin(rad) * nn.x + Math.cos(rad) * nn.y >= 0 ? 1 : -1;
                        const t2 = `sp. ${Math.round(m.spessoreMuroM * 100)} cm · netta ${fmtMetri(m.internaM)}`;
                        return (
                          <text x={M.x} y={M.y + sotto * 25} textAnchor="middle" dominantBaseline="middle" fontSize={11.5} fontWeight={600} fill="#cfd5f2" stroke="#0b1020" strokeWidth={3} paintOrder="stroke">
                            {t2}
                          </text>
                        );
                      })()}
                    </g>
                  )}
                </g>
              );
            })}
            {/* numeri degli angoli e maniglie */}
            {sel_ &&
              w.map((q, i) => {
                const scelto = selValida?.t === "punto" && selValida.i === i;
                const dx = q.x - centro.x;
                const dy = q.y - centro.y;
                const d = Math.hypot(dx, dy) || 1;
                return (
                  <g key={`p${i}`}>
                    {scelto && <circle cx={q.x} cy={q.y} r={13} fill="none" stroke={VERDE} strokeWidth={2.5} />}
                    <circle cx={q.x} cy={q.y} r={scelto ? 7 : s.dubbi.includes(i) ? 7 : 5.5} fill={scelto ? VERDE : s.dubbi.includes(i) ? "#ffb454" : "#8f7df5"} stroke={SFONDO} strokeWidth={2} />
                    <text x={q.x + (dx / d) * 20} y={q.y + (dy / d) * 20} textAnchor="middle" dominantBaseline="middle" fontSize={10} fill="#6f7ba6">
                      {i + 1}
                    </text>
                  </g>
                );
              })}
          </g>
          );
        })}

        {/* quote sul muro scelto: porta/finestra (distanze dagli angoli e larghezza) oppure catena di quote tra angoli e punti di riferimento */}
        {(() => {
          // un punto di riferimento scelto, o un muro scelto che ha punti, mostra le distanze tra punti consecutivi
          const sulMuro = (r: { s: Stanza; w: Punto[]; sgn: number }, lato: number, evid: (m0: number, m1: number) => boolean) => {
            const { s, w, sgn } = r;
            const P = w[lato];
            const Q = w[(lato + 1) % w.length];
            const lun = distanza(s.punti[lato], s.punti[(lato + 1) % w.length]);
            if (!P || !Q || !(lun > 0)) return null;
            const ux = (Q.x - P.x) / (distanza(P, Q) || 1);
            const uy = (Q.y - P.y) / (distanza(P, Q) || 1);
            const n = interno(ux, uy, sgn);
            const off = 26;
            const pos = [0, ...s.aperture.filter((x) => x.tipo === "riferimento" && x.lato === lato).map((x) => Math.min(Math.max(x.posizione, 0), lun)).sort((x, y) => x - y), lun];
            const tratti: [number, number][] = pos.slice(1).map((m, i) => [pos[i], m]);
            return { P, Q, lun, n, off, tratti, evid };
          };
          const disegna = (d: NonNullable<ReturnType<typeof sulMuro>>, key: string) => {
            const { P, Q, lun, n, off, tratti, evid } = d;
            let ang = (Math.atan2(Q.y - P.y, Q.x - P.x) * 180) / Math.PI;
            if (ang > 90 || ang <= -90) ang += 180;
            const pt = (m: number, o: number) => ({ x: P.x + (Q.x - P.x) * (m / lun) + n.x * o, y: P.y + (Q.y - P.y) * (m / lun) + n.y * o });
            return (
              <g key={key} style={{ pointerEvents: "none" }}>
                {tratti.map(([m0, m1], j) => {
                  if (m1 - m0 < 0.004) return null;
                  const A = pt(m0, off);
                  const B = pt(m1, off);
                  const lunPx = distanza(A, B);
                  const mid = pt((m0 + m1) / 2, off);
                  const T0 = pt(m0, off - 5);
                  const T1 = pt(m0, off + 5);
                  const T2 = pt(m1, off - 5);
                  const T3 = pt(m1, off + 5);
                  const ev = evid(m0, m1);
                  return (
                    <g key={j}>
                      <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={ev ? VERDE : "#9aa4c7"} strokeWidth={1.5} />
                      <line x1={T0.x} y1={T0.y} x2={T1.x} y2={T1.y} stroke={ev ? VERDE : "#9aa4c7"} strokeWidth={1.5} />
                      <line x1={T2.x} y1={T2.y} x2={T3.x} y2={T3.y} stroke={ev ? VERDE : "#9aa4c7"} strokeWidth={1.5} />
                      {lunPx > 30 && (
                        <text x={mid.x + n.x * 11} y={mid.y + n.y * 11} transform={`rotate(${ang} ${mid.x + n.x * 11} ${mid.y + n.y * 11})`} textAnchor="middle" dominantBaseline="middle" fontSize={12} fontWeight={ev ? 700 : 500} fill={ev ? VERDE : "#e9ecfa"} stroke={SFONDO} strokeWidth={3} paintOrder="stroke">
                          {fmtMetri(m1 - m0)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          };

          if (aperturaSel) {
            const { s, a, w, sgn } = aperturaSel;
            if (a.tipo === "riferimento") {
              const d = sulMuro({ s, w, sgn }, a.lato, (m0, m1) => Math.abs(m0 - a.posizione) < 1e-6 || Math.abs(m1 - a.posizione) < 1e-6);
              return d ? disegna(d, "qr") : null;
            }
            const lun = distanza(s.punti[a.lato], s.punti[(a.lato + 1) % w.length]);
            const d = sulMuro({ s, w, sgn }, a.lato, () => false);
            if (!d || !(lun > 0)) return null;
            return disegna({ ...d, tratti: [[0, a.posizione], [a.posizione, a.posizione + a.larghezza], [a.posizione + a.larghezza, lun]], evid: (m0) => Math.abs(m0 - a.posizione) < 1e-6 }, "qa");
          }
          if (selValida?.t === "lato") {
            const r = stanzeS.find((x) => x.s.id === selValida.s);
            if (!r || !r.s.aperture.some((x) => x.tipo === "riferimento" && x.lato === selValida.i)) return null;
            const d = sulMuro(r, selValida.i, () => false);
            return d ? disegna(d, "ql") : null;
          }
          return null;
        })()}

        {guida && (
          <circle
            cx={S(guida.punto).x}
            cy={S(guida.punto).y}
            r={11}
            fill="none"
            stroke={guida.tipo === "punto" ? VERDE : guida.tipo === "lato" ? "#5ce1e6" : "#ffb454"}
            strokeWidth={2}
            style={{ pointerEvents: "none" }}
          />
        )}
      </svg>

      {vuoto && (
        <div className="ed-vuoto">
          <strong>Planimetria vuota</strong>
          <span>{lettura ? "Non ci sono ancora stanze: aggiungile con «Modifica rilievo»." : "Tocca «＋ Stanza» per iniziare: una forma di partenza oppure il rilievo con la fotocamera."}</span>
        </div>
      )}

      {/* Barra in alto: sempre visibile, con Annulla e Ripeti */}
      {lettura ? (
        <div className="ed-top">
          <Link href={lettura.indietro} className="ed-ic" aria-label="Torna al progetto" title="Torna al progetto">
            ←
          </Link>
          <span className="ed-titolo-lettura">{lettura.titolo}</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="ed-ic" onClick={() => setImpostazioni((x) => !x)} aria-label="Quote e unità" title="Quote e unità">
            ⚙
          </button>
          <Link href={lettura.modifica} className="ed-ib ed-ib-lab" title="Correggi le misure nell'editor">
            Modifica rilievo
          </Link>
        </div>
      ) : (
      <div className="ed-top">
        <Link href={indietro ?? "/progetti"} onClick={onIndietro ? (e) => { e.preventDefault(); onIndietro(); } : undefined} className="ed-ic" aria-label="Torna al progetto" title="Torna al progetto">
          ←
        </Link>
        <button type="button" className="ed-ic" onClick={annulla} disabled={!puoAnnullare} aria-label="Annulla" title="Annulla">
          ↶
        </button>
        <button type="button" className="ed-ic" onClick={ripeti} disabled={!puoRipetere} aria-label="Ripeti" title="Ripeti">
          ↷
        </button>
        <span className={`ed-stato ${stato}`} title={titoloStato} aria-label={titoloStato}>
          {iconaStato}
        </span>
        <span style={{ flex: 1 }} />
        <button type="button" className="ed-ic" onClick={() => { setMenu((x) => !x); setImpostazioni(false); }} aria-label="Menu" title="Menu">
          ☰
        </button>
      </div>
      )}

      {menu && !lettura && (
        <div className="ed-menu" role="menu">
          <button type="button" onClick={() => { setSezione("riepilogo"); setMenu(false); }}>📋 Riepilogo del rilievo</button>
          <button type="button" onClick={() => { setSezione("salvataggio"); setMenu(false); }}>💾 Salvataggio, esporta, importa</button>
          <button type="button" onClick={() => { setImpostazioni(true); setMenu(false); }}>⚙ Aggancio, griglia, quote, unità</button>
        </div>
      )}

      {impostazioni && (
        <div className="ed-pop">
          <label className="ed-riga">
            <input type="checkbox" checked={aggancio} onChange={(e) => setAggancio(e.target.checked)} />
            Aggancio ai punti vicini
          </label>
          <label className="ed-riga">
            Griglia
            <select value={griglia} onChange={(e) => setGriglia(Number(e.target.value))}>
              <option value={0}>Nessuna</option>
              <option value={0.05}>5 cm</option>
              <option value={0.1}>10 cm</option>
              <option value={0.5}>50 cm</option>
            </select>
          </label>
          <div className="ed-riga">
            Quote
            {(
              [
                ["spento", "Spento"],
                ["selezionato", "Scelta"],
                ["tutto", "Tutto"],
              ] as const
            ).map(([m, nome]) => (
              <button key={m} type="button" className={modoQuote === m ? "ed-b ed-on" : "ed-b"} onClick={() => setModoQuote(m)}>
                {nome}
              </button>
            ))}
          </div>
          <div className="ed-riga">
            Unità
            {(["mm", "cm", "m"] as Unita[]).map((u) => (
              <button key={u} type="button" className={unita === u ? "ed-b ed-on" : "ed-b"} onClick={() => onUnita(u)}>
                {u}
              </button>
            ))}
          </div>
          <button type="button" className="ed-b" onClick={() => setImpostazioni(false)}>
            Chiudi
          </button>
        </div>
      )}

      {lettura && (
        <div className="ed-ctx-wrap">
          <div className="ed-ctx">{lettura.azioni(selValida, misureNette)}</div>
        </div>
      )}
      {contesto && !lettura && (
        <div className="ed-ctx-wrap">
          <div className="ed-ctx">{BarraVoci({ c: contesto })}</div>
          {altroAperto && vociAltre.length > 0 && (
            <div className="ed-altro" role="menu" onPointerDown={(e) => e.stopPropagation()}>
              {vociAltre.map((x) => (
                <button key={x.nome} type="button" role="menuitem" className={x.peric ? "ed-ib ed-ib-riga ed-peric" : "ed-ib ed-ib-riga"} disabled={x.dis} onClick={() => { setAltroAperto(false); x.onClick(); }}>
                  <Ico n={x.n} size={20} />
                  <span>{x.nome}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {menuDx && contesto && !sezione && !modale && (
        <div
          className="ed-menu-dx"
          role="menu"
          style={{ left: Math.max(4, Math.min(menuDx.x, dim.w - 230)), top: Math.max(4, Math.min(menuDx.y, dim.h - 380)) }}
          onClick={() => setMenuDx(null)}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {ElencoVoci({ c: contesto })}
        </div>
      )}

      {/* Zoom (utile con il mouse) e "adatta" */}
      <div className="ed-zoom">
        <button type="button" className="ed-ic" onClick={() => zoomIn(1.4, W / 2, H / 2)} aria-label="Ingrandisci">
          +
        </button>
        <button type="button" className="ed-ic" onClick={() => zoomIn(1 / 1.4, W / 2, H / 2)} aria-label="Riduci">
          −
        </button>
        <button type="button" className="ed-ic" onClick={adatta} aria-label="Adatta alla vista" title="Adatta alla vista">
          ⌖
        </button>
      </div>
      {!lettura && (
        <button type="button" className="ed-fab" onClick={() => apriForme(null)}>
          ＋ Stanza
        </button>
      )}

      {/* Finestre di dialogo */}
      {modale === "traccia" && tracciaDa && (
        <EditorTraccia
          unita={unita}
          partenza={tracciaDa.nome}
          onChiudi={() => { setModale(null); setTracciaDa(null); }}
          onCrea={(passi) => {
            const nuovo = prog.stanze.length + 1;
            const r = aggiungiTraccia(progRef.current, passi, tracciaDa.punto);
            if ("errore" in r) return r.errore;
            onApplica(() => r.prog);
            setTimeout(() => {
              const ultima = progRef.current.stanze[progRef.current.stanze.length - 1];
              if (ultima && progRef.current.stanze.length === nuovo) setSel({ t: "stanza", s: ultima.id });
            }, 0);
            setAvvisoLocale(r.avviso ?? null);
            setModale(null);
            setTracciaDa(null);
            return null;
          }}
        />
      )}
      {avvisoLocale && (
        <div className="ed-avviso" role="status">
          <span>{avvisoLocale}</span>
          <button type="button" onClick={() => setAvvisoLocale(null)} aria-label="Chiudi">✕</button>
        </div>
      )}
      {modale === "forme" && (
        <ModaleForme
          accanto={!!formeAttacca}
          daPunto={!!formeDaPunto}
          onForma={aggiungiFormaQui}
          onLinea={formeAttacca || formeDaPunto ? undefined : aggiungiMuretto}
          onTraccia={
            formeAttacca
              ? undefined
              : () => {
                  const vv = vistaRef.current;
                  setTracciaDa(formeDaPunto ? { punto: formeDaPunto, nome: "questo punto" } : { punto: { x: vv.cx, y: vv.cy }, nome: "il centro dello schermo" });
                  setFormeDaPunto(null);
                  setModale("traccia");
                }
          }
          onRilievo={() => {
            const att = formeAttacca;
            setModale(null);
            setFormeAttacca(null);
            onRileva(att ?? undefined);
          }}
          onChiudi={() => {
            setModale(null);
            setFormeAttacca(null);
            setFormeDaPunto(null);
          }}
        />
      )}
      {modale === "linea" && selValida?.t === "lato" && stanzaSel && (() => {
        const i = selValida.i;
        const s = stanzaSel;
        const idMuro = s.muri[i];
        const lun = distanza(s.punti[i], s.punti[(i + 1) % s.punti.length]);
        const lato = latoQuota[idMuro] ?? "fuori";
        // l'allineamento è memorizzato rispetto alla PRIMA stanza che usa il muro: per l'altra stanza dentro e fuori si scambiano
        const proprietaria = prog.stanze.find((x) => x.muri.includes(idMuro));
        const invertiAl = !!proprietaria && proprietaria.id !== s.id;
        const scambia = (a: "centro" | "interno" | "esterno") => (a === "interno" ? "esterno" : a === "esterno" ? "interno" : a);
        const ini: EsitoLinea = {
          lunghezza: aTesto(lun),
          spessore: String(Math.round(spessoreDi(prog, idMuro) * 1000) / 10).replace(".", ","),
          mostra: lato !== "nascosta",
          lato: lato === "dentro" ? "dentro" : "fuori",
          allineamento: invertiAl ? scambia(allineamentoDi(prog, idMuro)) : allineamentoDi(prog, idMuro),
        };
        return (
          <ModaleLinea
            iniziale={ini}
            unita={unita}
            onChiudi={() => setModale(null)}
            onApplica={(e) => {
              const L = daTesto(e.lunghezza);
              if (L > 0 && Math.abs(L - lun) > 1e-6) {
                if (puntoBloccato(s, i + 1)) setAvvisoLocale("Questo lato è verificato (o lo è un lato vicino): per cambiare la misura togli la spunta «Verificata» in Misure.");
                else onApplica((p) => impostaLunghezzaLato(p, s.id, i, L));
              }
              const sp = parseFloat(e.spessore.replace(",", ".")) / 100;
              if (sp > 0 && sp <= 1 && Math.abs(sp - spessoreDi(prog, idMuro)) > 1e-9) onApplica((p) => impostaSpessoreMuroIntero(p, idMuro, sp, s.id), "t:spessore");
              const al = invertiAl ? scambia(e.allineamento) : e.allineamento;
              if (al !== allineamentoDi(prog, idMuro)) onApplica((p) => impostaAllineamento(p, idMuro, al));
              setLatoQuota((m) => ({ ...m, [idMuro]: e.mostra ? e.lato : "nascosta" }));
              setModale(null);
            }}
          />
        );
      })()}
      {modale === "apertura" && selValida?.t === "apertura" && stanzaSel && (() => {
        const s = stanzaSel;
        const ap = s.aperture.find((a) => a.id === selValida.id);
        if (!ap) return null;
        const n = s.punti.length;
        const lun = distanza(s.punti[ap.lato], s.punti[(ap.lato + 1) % n]);
        const ini: EsitoApertura = {
          tipo: ap.tipo,
          a: aTesto(ap.posizione),
          larghezza: aTesto(ap.larghezza),
          b: aTesto(Math.max(lun - ap.posizione - ap.larghezza, 0)),
          altezza: ap.altezza ? aTesto(ap.altezza) : "",
          davanzale: ap.davanzale ? aTesto(ap.davanzale) : "",
          ultimo: "a",
          cerniera: ap.cerniera ?? "sinistra",
          verso: ap.verso ?? "interno",
        };
        // punti che chiudono i tratti del muro: angolo, punti di riferimento, angolo
        const nomiRif = sigle(s.aperture);
        const ancore = [
          { pos: 0, nome: `angolo ${ap.lato + 1}` },
          ...s.aperture
            .filter((a) => a.tipo === "riferimento" && a.lato === ap.lato && a.id !== ap.id)
            .sort((x, y) => x.posizione - y.posizione)
            .map((a) => ({ pos: a.posizione, nome: nomiRif[a.id] ?? "R" })),
          { pos: lun, nome: `angolo ${((ap.lato + 1) % n) + 1}` },
        ];
        const intervalli = ancore.slice(0, -1).map((x, i) => ({ da: x.pos, a: ancore[i + 1].pos, nomeDa: x.nome, nomeA: ancore[i + 1].nome }));
        return (
          <ModaleApertura
            intervalli={intervalli}
            lunghezzaMuro={lun}
            nuova={aperturaNuova === ap.id}
            iniziale={ini}
            angoloA={ap.lato + 1}
            angoloB={((ap.lato + 1) % n) + 1}
            unita={unita}
            onChiudi={() => setModale(null)}
            onElimina={() => {
              elimina();
              setModale(null);
            }}
            onApplica={(e) => {
              const W0 = daTesto(e.larghezza);
              const larghezza = e.tipo === "riferimento" ? 0 : Math.min(W0 > 0.05 ? W0 : ap.larghezza > 0.05 ? ap.larghezza : LARGHEZZA_APERTURA[e.tipo], lun);
              const A = daTesto(e.a);
              const B = daTesto(e.b);
              const pos = e.ultimo === "b" && B >= 0 ? lun - larghezza - B : A >= 0 ? A : ap.posizione;
              const h = daTesto(e.altezza);
              const dv = daTesto(e.davanzale);
              onApplica((p) =>
                modificaApertura(p, s.id, ap.id, (a) => ({
                  ...a,
                  tipo: e.tipo,
                  larghezza,
                  posizione: Math.min(Math.max(pos, 0), Math.max(lun - larghezza, 0)),
                  altezza: h > 0 ? h : undefined,
                  davanzale: e.tipo === "finestra" && dv > 0 ? dv : undefined,
                  ...(e.tipo === "porta" ? { cerniera: e.cerniera, verso: e.verso } : {}),
                })),
              );
              setModale(null);
            }}
          />
        );
      })()}
      {modale === "muretto" && lineaSel && (
        <ModaleMuretto
          lunghezza={aTesto(distanza(lineaSel.a, lineaSel.b))}
          spessore={String(Math.round(lineaSel.spessore * 1000) / 10).replace(".", ",")}
          unita={unita}
          onChiudi={() => setModale(null)}
          onElimina={() => {
            elimina();
            setModale(null);
          }}
          onApplica={(l, sp) => {
            const lun = daTesto(l);
            const spessore = parseFloat(sp.replace(",", ".")) / 100;
            onApplica((p) => {
              let q = p;
              if (lun > 0) q = impostaLunghezzaLinea(q, lineaSel.id, lun);
              if (spessore > 0 && spessore <= 1) q = modificaLinea(q, lineaSel.id, { spessore });
              return q;
            });
            setModale(null);
          }}
        />
      )}
      {modale === "altezza" && selValida && stanzaSel && (
        <ModaleAltezza
          titolo={`Altezza di ${stanzaSel.nome.trim() || "questa stanza"}`}
          nota="Vale per tutte le pareti della stanza (2,50 m se non cambi nulla)."
          valore={altezzaBase(stanzaSel)}
          unita={unita}
          onSalva={(h) =>
            onApplica((p) => ({
              ...p,
              stanze: p.stanze.map((r) => {
                if (r.id !== stanzaSel.id) return r;
                const { altezza: _a, altezzeAngoli: _b, ...resto } = r;
                void _a;
                void _b;
                return { ...resto, altezza: h };
              }),
            }), "t:altezza")
          }
          onPerAngolo={() => setModale("stanza")}
          onChiudi={() => setModale(null)}
        />
      )}
      {modale === "altezzaAngolo" && selValida?.t === "punto" && stanzaSel && (
        <ModaleAltezza
          titolo={`Altezza all'angolo ${selValida.i + 1}`}
          nota="Se gli angoli hanno altezze diverse il soffitto è inclinato: tra due angoli la parete sale o scende in linea retta."
          valore={altezzeAngoliDi(stanzaSel)[selValida.i]}
          unita={unita}
          onSalva={(h) => onApplica((p) => ({ ...p, stanze: p.stanze.map((r) => (r.id === stanzaSel.id ? impostaAltezzaAngolo(r, selValida.i, h) : r)) }), "t:altezza")}
          onChiudi={() => setModale(null)}
        />
      )}
      {modale === "stanza" && selValida && stanzaSel && (
        <ModaleStanza
          nome={stanzaSel.nome}
          onNome={(nome) => onApplica((p) => ({ ...p, stanze: p.stanze.map((r) => (r.id === stanzaSel.id ? { ...r, nome } : r)) }), "t:nome")}
          onRuota={(g) => stanzaSel.bloccata ? undefined : onApplica((p) => (Math.abs(g) === 90 ? normalizzaMuri(ruotaStanza(p, stanzaSel.id, (g * Math.PI) / 180)) : ruotaStanza(p, stanzaSel.id, (g * Math.PI) / 180)), Math.abs(g) === 90 ? undefined : "ruota")}
          altezza={altezzaBase(stanzaSel)}
          altezzeAngoli={stanzaSel.altezzeAngoli && stanzaSel.altezzeAngoli.length === stanzaSel.punti.length ? stanzaSel.altezzeAngoli : undefined}
          nAngoli={stanzaSel.punti.length}
          unita={unita}
          onAltezza={(tutta, angoli) =>
            onApplica((p) => ({
              ...p,
              stanze: p.stanze.map((r) => {
                if (r.id !== stanzaSel.id) return r;
                const { altezza: _a, altezzeAngoli: _b, ...resto } = r;
                void _a;
                void _b;
                return { ...resto, ...(tutta ? { altezza: tutta } : {}), ...(angoli ? { altezzeAngoli: angoli } : {}) };
              }),
            }), "t:altezza")
          }
          onChiudi={() => setModale(null)}
        />
      )}

      {/* Pannello a schermo intero: misure della stanza, riepilogo, salvataggio (senza uscire dall'editor) */}
      {sezione && (
        <div className="ed-pannello">
          <div className="ed-sheet">
          <div className="ed-pannello-top">
            <button type="button" className="ed-ic" onClick={() => { setSezione(null); setFocus(undefined); }} aria-label="Torna al disegno">
              ←
            </button>
            <strong>{sezione === "stanza" ? "Stanza" : sezione === "riepilogo" ? "Riepilogo del rilievo" : "Salvataggio"}</strong>
          </div>
          <div className="ed-pannello-corpo">{renderPannello(sezione, focus, onVai)}</div>
          </div>
        </div>
      )}
    </div>
  );
}

// Baricentro del poligono (se degenere, media dei vertici)
function centroide(w: Punto[]): Punto {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < w.length; i++) {
    const p = w[i];
    const q = w[(i + 1) % w.length];
    const f = p.x * q.y - q.x * p.y;
    a += f;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  if (Math.abs(a) < 1e-6) return { x: w.reduce((t, p) => t + p.x, 0) / w.length, y: w.reduce((t, p) => t + p.y, 0) / w.length };
  return { x: cx / (3 * a), y: cy / (3 * a) };
}


// ---- Piani: l'editor mostra e modifica un piano alla volta ----

type PropsEditor = Omit<Parameters<typeof EditorPiantaBase>[0], "numeri" | "onVai" | "vaiId" | "onVaiFatto">;

export default function EditorPianta(props: PropsEditor) {
  const { prog, onApplica } = props;
  const piani = elencoPiani(prog);
  const [pianoSc, setPianoSc] = useState<string | null>(null);
  const [menuPiano, setMenuPiano] = useState(false);
  const [nomeMod, setNomeMod] = useState<string | null>(null);
  const [mostraSotto, setMostraSotto] = useState(true); // piano sotto in trasparenza
  const [overlay, setOverlay] = useState(false); // pannello/finestra aperti nell'editor
  const numeri = useMemo(() => numeriStanze(prog), [prog]);
  const [vaiId, setVaiId] = useState<string | null>(null);
  const vai = (id: string) => {
    const s = prog.stanze.find((x) => x.id === id);
    if (s) setPianoSc(pianoDi(prog, s)); // la stanza può stare su un altro piano
    setVaiId(id);
  };

  // piano mostrato: quello scelto, altrimenti quello della stanza corrente, altrimenti il primo
  const stanzaCorr = prog.stanze.find((x) => x.id === prog.corrente);
  const pianoId = pianoSc && piani.some((q) => q.id === pianoSc) ? pianoSc : stanzaCorr ? pianoDi(prog, stanzaCorr) : piani[0].id;
  const idx = piani.findIndex((q) => q.id === pianoId);
  const vista = useMemo(() => vistaPiano(prog, pianoId), [prog, pianoId]);
  // il piano sotto (se c'è e l'interruttore è acceso)
  const idSotto = idx > 0 ? piani[idx - 1].id : null;
  const fantasma = useMemo(() => {
    if (!mostraSotto || !idSotto) return undefined;
    const v = vistaPiano(prog, idSotto);
    return { stanze: v.stanze.map((s) => puntiMondo(s)), linee: (v.linee ?? []).map((l) => [l.a, l.b] as [Punto, Punto]) };
  }, [prog, idSotto, mostraSotto]);

  // ciò che l'editor fa sul piano mostrato viene rimesso nel progetto intero
  const applicaPiano = useCallback(
    (fn: (p: Progetto) => Progetto, chiave?: string) => {
      onApplica((intero) => riunisciPiano(intero, fn(vistaPiano(intero, pianoId)), pianoId), chiave);
    },
    [onApplica, pianoId],
  );

  // una stanza nata altrove (per esempio dal rilievo AR) entra nel piano che si sta guardando
  const nuove = props.lettura ? [] : prog.stanze.filter((s) => !s.piano && pianoDi(prog, s) !== pianoId && idx > 0);
  useEffect(() => {
    if (!nuove.length) return;
    const ids = new Set(nuove.map((s) => s.id));
    onApplica((p) => ({ ...p, stanze: p.stanze.map((s) => (ids.has(s.id) ? { ...s, piano: pianoId } : s)) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nuove.length]);

  const cambia = (id: string) => {
    setPianoSc(id);
    setMenuPiano(false);
  };
  const aggiungi = (copia: boolean) => {
    const r = aggiungiPiano(prog, pianoId, copia);
    onApplica(() => r.prog);
    setPianoSc(r.id);
    setMenuPiano(false);
  };
  const vuoto = !prog.stanze.some((s) => pianoDi(prog, s) === pianoId) && !(prog.linee ?? []).some((l) => pianoDi(prog, l) === pianoId);

  return (
    <>
      <EditorPiantaBase {...props} numeri={numeri} onVai={vai} vaiId={vaiId} onVaiFatto={() => setVaiId(null)} prog={vista} onApplica={applicaPiano} fantasma={fantasma} onOverlay={setOverlay} />
      {props.avviso && (
        <div className="ed-avviso" role="status">
          <span>{props.avviso}</span>
          <button type="button" onClick={props.onChiudiAvviso} aria-label="Chiudi">✕</button>
        </div>
      )}
      {!overlay && (
      <div className="ed-piani">
        <button type="button" className="ed-ic" disabled={idx >= piani.length - 1} onClick={() => cambia(piani[idx + 1].id)} aria-label="Piano sopra" title="Piano sopra">
          ▲
        </button>
        <button type="button" className="ed-piano-nome" onClick={() => { if (props.lettura) return; setMenuPiano((x) => !x); setNomeMod(null); }}>
          {piani[idx]?.nome ?? "Piano"}
          {piani.length > 1 ? <small> {idx + 1}/{piani.length}</small> : null}
        </button>
        <button type="button" className="ed-ic" disabled={idx <= 0} onClick={() => cambia(piani[idx - 1].id)} aria-label="Piano sotto" title="Piano sotto">
          ▼
        </button>
        {idx > 0 && (
          <button type="button" className={`ed-ic${mostraSotto ? " ed-ic-on" : ""}`} onClick={() => setMostraSotto((x) => !x)} aria-label="Mostra il piano sotto in trasparenza" title={mostraSotto ? "Nascondi il piano sotto" : "Mostra il piano sotto"}>
            👁
          </button>
        )}
      </div>
      )}
      {menuPiano && !overlay && (
        <div className="ed-piani-menu">
          <strong>Piani</strong>
          {[...piani].reverse().map((q) => (
            <div key={q.id} className="ed-piani-riga">
              <button type="button" className={q.id === pianoId ? "on" : ""} onClick={() => cambia(q.id)}>
                {q.nome}
              </button>
            </div>
          ))}
          {nomeMod === null ? (
            <button type="button" onClick={() => setNomeMod(piani[idx]?.nome ?? "")}>✎ Rinomina questo piano</button>
          ) : (
            <div className="ed-piani-riga">
              <input value={nomeMod} onChange={(e) => setNomeMod(e.target.value)} />
              <button type="button" onClick={() => { onApplica((p) => rinominaPiano(p, pianoId, nomeMod.trim() || "Piano")); setNomeMod(null); }}>OK</button>
            </div>
          )}
          <button type="button" onClick={() => aggiungi(false)}>＋ Aggiungi piano vuoto</button>
          <button type="button" disabled={vuoto} onClick={() => aggiungi(true)}>⧉ Aggiungi piano con il perimetro di questo</button>
          <button type="button" disabled={idx >= piani.length - 1} onClick={() => onApplica((p) => spostaPiano(p, pianoId, 1))}>▲ Sposta il piano in alto</button>
          <button type="button" disabled={idx <= 0} onClick={() => onApplica((p) => spostaPiano(p, pianoId, -1))}>▼ Sposta il piano in basso</button>
          <button type="button" className="ed-peric" disabled={!vuoto || piani.length <= 1} onClick={() => { const q = eliminaPiano(prog, pianoId); onApplica(() => q); setPianoSc(null); setMenuPiano(false); }}>
            🗑 Elimina il piano (solo se vuoto)
          </button>
          <button type="button" onClick={() => setMenuPiano(false)}>Chiudi</button>
        </div>
      )}
    </>
  );
}
