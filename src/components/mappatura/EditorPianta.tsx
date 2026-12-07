"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { area, distanza, fmtMetri, fmtMq, trattoApertura, type Punto, type Unita } from "@/lib/mappatura/geometria";
import {
  agganciaPunto,
  agganciaStanza,
  daMondo,
  TOLLERANZA_COINCIDENZA,
  type Guida,
  type Lato,
  type OpzioniAggancio,
} from "@/lib/mappatura/aggancio";
import {
  dividiLatoProg,
  impostaSpessore,
  normalizzaMuri,
  riagganciaApertura,
  ruotaStanza,
  spessoreDi,
  spostaPuntoProg,
  spostaStanza,
  stanzaCondivisa,
  type Progetto,
  type Stanza,
} from "@/lib/mappatura/progetto";
import {
  aggiungiApertura,
  aggiungiForma,
  dentroPoligono,
  distanzaDaSegmento,
  duplicaStanza,
  eliminaAngolo,
  eliminaApertura,
  eliminaStanza,
  FORME,
  impostaLunghezzaLato,
  latoVicinoMondo,
  modificaApertura,
  puntiMondo,
  type Forma,
} from "@/lib/mappatura/editor";

// ---- Editor a schermo intero della pianta (stile "app di disegno"): canvas con pan, zoom e selezione ----
// Il canvas è un unico SVG; la vista (centro + pixel per metro) è locale. La pagina NON si ingrandisce:
// zoom e pan agiscono solo sul disegno, barre e pulsanti restano fissi.

type Vista = { cx: number; cy: number; k: number }; // centro (mondo, m) e pixel per metro
const K_MIN = 6;
const K_MAX = 700;

type Sel =
  | { t: "stanza"; s: string }
  | { t: "punto"; s: string; i: number }
  | { t: "lato"; s: string; i: number }
  | { t: "apertura"; s: string; id: number }
  | null;

type Modifica =
  | { k: "stanza"; id: string; p0: Punto; origine0: Punto; vertici0: Punto[]; fissiP: Punto[]; fissiL: Lato[] }
  | { k: "punto"; id: string; i: number; p0: Punto; v0: Punto; fissiP: Punto[]; fissiL: Lato[] }
  | { k: "lato"; id: string; i: number; p0: Punto; a0: Punto; b0: Punto; fissiP: Punto[]; fissiL: Lato[] }
  | { k: "apertura"; id: string; aid: number };

type Gesto =
  | { tipo: "attesa"; pid: number; x0: number; y0: number; target: Sel }
  | { tipo: "pan"; pid: number; x: number; y: number }
  | { tipo: "modifica"; pid: number; m: Modifica }
  | { tipo: "pinch"; d0: number; k0: number; w0: Punto }
  | { tipo: "nessuno" };

export type StatoSalvataggio = "salvato" | "salvo" | "errore" | "conflitto";

const VERDE = "#5be3a0";
const MURO = "#c9d4ff";
const SFONDO = "#0b1020";

// Anteprima di una forma di partenza (icona)
function Anteprima({ forma }: { forma: Forma }) {
  const xs = forma.punti.map((p) => p.x);
  const ys = forma.punti.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(...xs) - minX;
  const h = Math.max(...ys) - minY;
  const f = 40 / Math.max(w, h);
  const pts = forma.punti.map((p) => `${4 + (p.x - minX) * f + (40 - w * f) / 2},${4 + (p.y - minY) * f + (40 - h * f) / 2}`).join(" ");
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden>
      <polygon points={pts} fill="#2a2352" stroke="#b4a8ff" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  );
}

// Campo numerico che si conferma uscendo dal campo o con Invio
function Campo({
  etichetta,
  valore,
  suffisso,
  onCambia,
}: {
  etichetta: string;
  valore: string;
  suffisso: string;
  onCambia: (testo: string) => void;
}) {
  return (
    <label className="ed-campo">
      <span>{etichetta}</span>
      <input
        key={valore}
        inputMode="decimal"
        defaultValue={valore}
        onBlur={(e) => {
          if (e.target.value !== valore) onCambia(e.target.value);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <span>{suffisso}</span>
    </label>
  );
}

export default function EditorPianta({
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
  onDettagli,
  onRileva,
}: {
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
  onDettagli: () => void; // chiude l'editor e mostra misure, riepilogo, esporta
  onRileva: () => void; // chiude l'editor e apre "rileva stanza" (AR / misure a mano)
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
  const [vassoio, setVassoio] = useState<null | "stanze" | "costruzioni" | "altro">("stanze");
  const [piazza, setPiazza] = useState<null | "porta" | "finestra">(null);
  const [impostazioni, setImpostazioni] = useState(false);
  const [aggancio, setAggancio] = useState(true);
  const [griglia, setGriglia] = useState(0);
  const [guida, setGuida] = useState<Guida>(null);
  const [confermaElimina, setConfermaElimina] = useState(false);

  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gesto = useRef<Gesto>({ tipo: "nessuno" });
  const aggRef = useRef({ aggancio, griglia });
  aggRef.current = { aggancio, griglia };
  const piazzaRef = useRef(piazza);
  piazzaRef.current = piazza;

  const setVista = useCallback((v: Vista) => {
    vistaRef.current = v;
    setVistaState(v);
  }, []);
  const setSel = useCallback((s: Sel) => {
    selRef.current = s;
    setSelState(s);
    setConfermaElimina(false);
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
      if ((e.target as HTMLElement).closest(".ed-vassoio, .ed-ctx, .ed-top")) return;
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
    const s = pr.stanze.find((r) => r.id === t.s);
    if (!s) return null;
    const mondo = puntiMondo(s);
    const p0 = toW(x, y);
    onInizio();
    if (t.t === "stanza") return { k: "stanza", id: s.id, p0, origine0: { ...s.origine }, vertici0: mondo, ...fissiDi(pr, s.id, []) };
    if (t.t === "punto") return { k: "punto", id: s.id, i: t.i, p0, v0: mondo[t.i], ...fissiDi(pr, s.id, [mondo[t.i]]) };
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
    const stanzaAtt = progRef.current.stanze.find((r) => r.id === m.id);
    if (!stanzaAtt) return;
    if (m.k === "punto") {
      const voluto = { x: m.v0.x + (pw.x - m.p0.x), y: m.v0.y + (pw.y - m.p0.y) };
      const r = agganciaPunto(voluto, m.fissiP, m.fissiL, o);
      setGuida(r.guida);
      const locale = daMondo(stanzaAtt, r.punto);
      onApplica((p) => spostaPuntoProg(p, m.id, m.i, locale), "drag");
    } else if (m.k === "stanza") {
      const dx = pw.x - m.p0.x;
      const dy = pw.y - m.p0.y;
      const r = agganciaStanza(m.vertici0.map((q) => ({ x: q.x + dx, y: q.y + dy })), m.fissiP, m.fissiL, o);
      setGuida(r.guida);
      const origine = { x: m.origine0.x + dx + r.dx, y: m.origine0.y + dy + r.dy };
      onApplica((p) => spostaStanza(p, m.id, origine), "drag");
    } else if (m.k === "lato") {
      const dx = pw.x - m.p0.x;
      const dy = pw.y - m.p0.y;
      const r = agganciaStanza([{ x: m.a0.x + dx, y: m.a0.y + dy }, { x: m.b0.x + dx, y: m.b0.y + dy }], m.fissiP, m.fissiL, o);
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

  // ---- Tocco: selezionare / mettere una porta ----
  function tocco(target: Sel, x: number, y: number) {
    const tipoNuovo = piazzaRef.current;
    if (tipoNuovo) {
      const t = colpisci(x, y, true);
      if (t && t.t === "lato") {
        const s = progRef.current.stanze.find((r) => r.id === t.s);
        if (s) {
          const v = latoVicinoMondo(s, toW(x, y));
          const id = s.aperture.reduce((m, a) => Math.max(m, a.id), 0) + 1;
          onApplica((p) => aggiungiApertura(p, s.id, t.i, tipoNuovo, v.t));
          onSeleziona(s.id);
          setSel({ t: "apertura", s: s.id, id });
          setPiazza(null);
        }
      }
      return;
    }
    setSel(target);
    if (target) onSeleziona(target.s);
    if (target) setVassoio(null);
  }

  // ---- Gesti sul canvas ----
  function pos(e: React.PointerEvent) {
    const r = radice.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function giu(e: React.PointerEvent) {
    const p = pos(e);
    ptrs.current.set(e.pointerId, p);
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* ok */
    }
    setImpostazioni(false);
    if (ptrs.current.size >= 2) {
      // due dita: zoom (e pan) sul disegno; un'eventuale modifica in corso si conclude
      if (gesto.current.tipo === "modifica") fineModifica();
      const [a, b] = [...ptrs.current.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      gesto.current = { tipo: "pinch", d0: Math.max(distanza(a, b), 1), k0: vistaRef.current.k, w0: toW(mid.x, mid.y) };
      return;
    }
    gesto.current = { tipo: "attesa", pid: e.pointerId, x0: p.x, y0: p.y, target: colpisci(p.x, p.y, !!piazzaRef.current) };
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
      if (uguale && !piazzaRef.current) {
        const m = avviaModifica(t!, p.x, p.y);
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
    if (g.tipo === "modifica" && g.pid === e.pointerId) muoviModifica(g.m, p.x, p.y);
  }

  function su(e: React.PointerEvent) {
    if (!ptrs.current.has(e.pointerId)) return;
    const p = pos(e);
    ptrs.current.delete(e.pointerId);
    const g = gesto.current;
    if (g.tipo === "attesa" && g.pid === e.pointerId && e.type === "pointerup") tocco(g.target, p.x, p.y);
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
      if (e.key === "Escape") {
        setSel(null);
        setPiazza(null);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        elimina();
      }
    }
    window.addEventListener("keydown", tasto);
    return () => window.removeEventListener("keydown", tasto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  // ---- Azioni sulla selezione ----
  const stanzaSel: Stanza | null = sel ? (prog.stanze.find((s) => s.id === sel.s) ?? null) : null;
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

  function elimina() {
    const s = selRef.current;
    if (!s) return;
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
    onApplica((p) => aggiungiForma(p, f, { x: v.cx, y: v.cy }));
    // la stanza appena aggiunta è la "corrente": la si seleziona dopo il rendering
    setTimeout(() => {
      const ultima = progRef.current.stanze[progRef.current.stanze.length - 1];
      if (ultima && progRef.current.stanze.length === nuovo) setSel({ t: "stanza", s: ultima.id });
    }, 0);
    setVassoio(null);
  }

  function scegliCostruzione(tipo: "porta" | "finestra") {
    if (selValida?.t === "lato") {
      const s = prog.stanze.find((r) => r.id === selValida.s);
      if (s) {
        const lun = distanza(s.punti[selValida.i], s.punti[(selValida.i + 1) % s.punti.length]);
        const id = s.aperture.reduce((m, a) => Math.max(m, a.id), 0) + 1;
        onApplica((p) => aggiungiApertura(p, s.id, selValida.i, tipo, lun / 2));
        setSel({ t: "apertura", s: s.id, id });
        setVassoio(null);
        return;
      }
    }
    setPiazza(tipo);
    setVassoio(null);
    setSel(null);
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

  const vuoto = prog.stanze.length === 0;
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

  function barraContesto() {
    if (piazza) {
      return (
        <>
          <span className="ed-testo">Tocca un muro per mettere {piazza === "porta" ? "la porta" : "la finestra"}</span>
          <button type="button" className="ed-b" onClick={() => setPiazza(null)}>
            Annulla
          </button>
        </>
      );
    }
    if (!selValida || !stanzaSel) return null;
    const s = stanzaSel;
    if (selValida.t === "stanza") {
      return (
        <>
          <input
            className="ed-nome"
            aria-label="Nome della stanza"
            value={s.nome}
            placeholder="Nome stanza"
            onChange={(e) => onApplica((p) => ({ ...p, stanze: p.stanze.map((r) => (r.id === s.id ? { ...r, nome: e.target.value } : r)) }), "t:nome")}
          />
          <span className="ed-testo">{fmtMq(area(s.punti))}</span>
          <button type="button" className="ed-b" title="Ruota di 90° a sinistra" onClick={() => onApplica((p) => normalizzaMuri(ruotaStanza(p, s.id, -Math.PI / 2)))}>
            ↺ 90°
          </button>
          <button type="button" className="ed-b" title="Ruota di 90° a destra" onClick={() => onApplica((p) => normalizzaMuri(ruotaStanza(p, s.id, Math.PI / 2)))}>
            ↻ 90°
          </button>
          <button type="button" className="ed-b" title="Ruota di 1°" onClick={() => onApplica((p) => ruotaStanza(p, s.id, Math.PI / 180), "ruota")}>
            +1°
          </button>
          <button type="button" className="ed-b" title="Ruota di -1°" onClick={() => onApplica((p) => ruotaStanza(p, s.id, -Math.PI / 180), "ruota")}>
            −1°
          </button>
          <button type="button" className="ed-b" onClick={() => onApplica((p) => duplicaStanza(p, s.id))}>
            ⧉ Duplica
          </button>
          {confermaElimina ? (
            <>
              <button type="button" className="ed-b ed-peric" onClick={elimina}>
                Sì, elimina
              </button>
              <button type="button" className="ed-b" onClick={() => setConfermaElimina(false)}>
                No
              </button>
            </>
          ) : (
            <button type="button" className="ed-b ed-peric" onClick={() => setConfermaElimina(true)}>
              🗑 Elimina
            </button>
          )}
        </>
      );
    }
    if (selValida.t === "punto") {
      return (
        <>
          <span className="ed-testo">Angolo {selValida.i + 1} · trascinalo per spostarlo</span>
          <button type="button" className="ed-b" disabled={s.punti.length <= 3} onClick={elimina}>
            Elimina angolo
          </button>
        </>
      );
    }
    if (selValida.t === "lato") {
      const i = selValida.i;
      const lun = distanza(s.punti[i], s.punti[(i + 1) % s.punti.length]);
      const altra = stanzaCondivisa(prog, s.id, i);
      return (
        <>
          <Campo etichetta="Lunghezza" valore={aTesto(lun)} suffisso={unita} onCambia={(t) => { const x = daTesto(t); if (x > 0) onApplica((p) => impostaLunghezzaLato(p, s.id, i, x)); }} />
          <Campo
            etichetta="Spessore"
            valore={String(Math.round(spessoreSel * 1000) / 10).replace(".", ",")}
            suffisso="cm"
            onCambia={(t) => { const x = parseFloat(t.replace(",", ".")) / 100; if (x > 0 && x <= 1) onApplica((p) => impostaSpessore(p, s.muri[i], x), "t:spessore"); }}
          />
          <button type="button" className="ed-b" onClick={() => onApplica((p) => normalizzaMuri(dividiLatoProg(p, s.id, i)))}>
            + Angolo a metà
          </button>
          {altra && <span className="ed-testo">Condiviso con «{altra.nome.trim() || "Senza nome"}»</span>}
        </>
      );
    }
    const ap = s.aperture.find((a) => a.id === selValida.id);
    if (!ap) return null;
    return (
      <>
        <span className="ed-testo">{ap.tipo === "porta" ? "Porta" : "Finestra"}</span>
        <Campo
          etichetta="Larghezza"
          valore={aTesto(ap.larghezza)}
          suffisso={unita}
          onCambia={(t) => { const x = daTesto(t); if (x > 0.05) onApplica((p) => modificaApertura(p, s.id, ap.id, (a, lun) => { const larghezza = Math.min(x, lun); return { ...a, larghezza, posizione: Math.min(a.posizione, Math.max(lun - larghezza, 0)) }; })); }}
        />
        <button type="button" className="ed-b" onClick={() => onApplica((p) => modificaApertura(p, s.id, ap.id, (a) => ({ ...a, tipo: a.tipo === "porta" ? "finestra" : "porta" })))}>
          {ap.tipo === "porta" ? "→ Finestra" : "→ Porta"}
        </button>
        <button type="button" className="ed-b ed-peric" onClick={elimina}>
          🗑 Elimina
        </button>
      </>
    );
  }

  const contesto = barraContesto();

  return (
    <div ref={radice} className="ed-root" onContextMenu={(e) => e.preventDefault()}>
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
        <rect width={W} height={H} fill={SFONDO} />
        <path d={grigliaPath.minori} stroke="#141c3a" strokeWidth={1} fill="none" />
        <path d={grigliaPath.metri} stroke="#222d57" strokeWidth={1} fill="none" />

        {prog.stanze.map((s) => {
          const w = puntiMondo(s).map(S);
          const sel_ = selValida?.s === s.id;
          const stanzaScelta = sel_ && selValida?.t === "stanza";
          const centro = centroide(w);
          return (
            <g key={s.id}>
              <polygon points={w.map((q) => `${q.x},${q.y}`).join(" ")} fill={stanzaScelta ? "#1a3340" : sel_ ? "#1b2550" : "#141c3a"} />
              {w.map((q, i) => {
                const r = w[(i + 1) % w.length];
                const idMuro = s.muri[i];
                const condiviso = prog.stanze.some((x) => x.id !== s.id && x.muri.includes(idMuro));
                const sp = Math.max(2, spessoreDi(prog, idMuro) * v.k);
                const evid = selValida?.t === "lato" && selValida.s === s.id && selValida.i === i;
                return (
                  <g key={`m${i}`} style={{ pointerEvents: "none" }}>
                    {evid && <line x1={q.x} y1={q.y} x2={r.x} y2={r.y} stroke={VERDE} strokeWidth={sp + 7} strokeLinecap="round" opacity={0.9} />}
                    <line x1={q.x} y1={q.y} x2={r.x} y2={r.y} stroke={stanzaScelta ? VERDE : condiviso ? "#8f7df5" : MURO} strokeWidth={sp} strokeLinecap="square" />
                  </g>
                );
              })}
              {s.aperture.map((a) => {
                const P = w[a.lato];
                const Q = w[(a.lato + 1) % w.length];
                if (!P || !Q) return null;
                const lun = distanza(s.punti[a.lato], s.punti[(a.lato + 1) % w.length]);
                const [t0, t1] = trattoApertura(a, lun);
                if (t1 <= t0) return null;
                const sp = Math.max(5, spessoreDi(prog, s.muri[a.lato]) * v.k + 3);
                const x1 = P.x + (Q.x - P.x) * t0;
                const y1 = P.y + (Q.y - P.y) * t0;
                const x2 = P.x + (Q.x - P.x) * t1;
                const y2 = P.y + (Q.y - P.y) * t1;
                const evid = selValida?.t === "apertura" && selValida.s === s.id && selValida.id === a.id;
                return (
                  <g key={`a${a.id}`} style={{ pointerEvents: "none" }}>
                    {evid && <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={VERDE} strokeWidth={sp + 7} strokeLinecap="round" />}
                    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={a.tipo === "porta" ? "#ffb454" : "#5ce1e6"} strokeWidth={sp} />
                  </g>
                );
              })}
              <g style={{ pointerEvents: "none" }}>
                <text x={centro.x} y={centro.y - 8} textAnchor="middle" dominantBaseline="middle" fontSize={11} letterSpacing={2} fill="#b4a8ff">
                  {(s.nome.trim() || "Stanza").toUpperCase()}
                </text>
                <text x={centro.x} y={centro.y + 9} textAnchor="middle" dominantBaseline="middle" fontSize={13} fontWeight={600} fill="#e9ecfa">
                  {fmtMq(area(s.punti))}
                </text>
                {/* quote dei lati: della stanza scelta (o di quella a cui appartiene l'angolo/muro scelto) */}
                {sel_ &&
                  w.map((q, i) => {
                    const r = w[(i + 1) % w.length];
                    const lungPx = distanza(q, r);
                    if (lungPx < 44) return null;
                    const mx = (q.x + r.x) / 2;
                    const my = (q.y + r.y) / 2;
                    let nx = -(r.y - q.y) / lungPx;
                    let ny = (r.x - q.x) / lungPx;
                    if (nx * (mx - centro.x) + ny * (my - centro.y) < 0) {
                      nx = -nx;
                      ny = -ny;
                    }
                    const off = Math.max(2, spessoreDi(prog, s.muri[i]) * v.k) / 2 + 13;
                    let ang = (Math.atan2(r.y - q.y, r.x - q.x) * 180) / Math.PI;
                    if (ang > 90 || ang < -90) ang += 180;
                    const tx = mx + nx * off;
                    const ty = my + ny * off;
                    const evid = selValida?.t === "lato" && selValida.i === i;
                    return (
                      <text
                        key={`q${i}`}
                        x={tx}
                        y={ty}
                        transform={`rotate(${ang} ${tx} ${ty})`}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={12}
                        fontWeight={evid ? 700 : 500}
                        fill={evid ? VERDE : "#c9d4ff"}
                        stroke={SFONDO}
                        strokeWidth={3}
                        paintOrder="stroke"
                      >
                        {fmtMetri(distanza(s.punti[i], s.punti[(i + 1) % s.punti.length]))}
                      </text>
                    );
                  })}
              </g>
              {/* maniglie degli angoli della stanza in uso */}
              {sel_ &&
                w.map((q, i) => {
                  const scelto = selValida?.t === "punto" && selValida.i === i;
                  return (
                    <g key={`p${i}`} style={{ pointerEvents: "none" }}>
                      {scelto && <circle cx={q.x} cy={q.y} r={13} fill="none" stroke={VERDE} strokeWidth={2.5} />}
                      <circle cx={q.x} cy={q.y} r={scelto ? 7 : 5.5} fill={scelto ? VERDE : "#8f7df5"} stroke={SFONDO} strokeWidth={2} />
                    </g>
                  );
                })}
            </g>
          );
        })}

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

      {vuoto && !piazza && (
        <div className="ed-vuoto">
          <strong>Progetto vuoto</strong>
          <span>Scegli una forma qui sotto per iniziare, poi toccala per selezionarla.</span>
        </div>
      )}

      {/* Barra in alto: sempre visibile, con Annulla e Ripeti */}
      <div className="ed-top">
        <Link href="/mappatura-stanza" className="ed-ic" aria-label="Tutti i progetti" title="Tutti i progetti">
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
        <button type="button" className="ed-ic" onClick={() => setImpostazioni((x) => !x)} aria-label="Impostazioni" title="Impostazioni">
          ⚙
        </button>
        <button type="button" className="ed-ic" onClick={onDettagli} aria-label="Dettagli, misure e riepilogo" title="Dettagli, misure e riepilogo">
          ☰
        </button>
      </div>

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
            Unità
            {(["mm", "cm", "m"] as Unita[]).map((u) => (
              <button key={u} type="button" className={unita === u ? "ed-b ed-on" : "ed-b"} onClick={() => onUnita(u)}>
                {u}
              </button>
            ))}
          </div>
        </div>
      )}

      {contesto && <div className="ed-ctx">{contesto}</div>}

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

      {/* Barra in basso fissa: Stanze · Costruzioni · Altro */}
      <div className="ed-basso">
        {vassoio === "stanze" && (
          <div className="ed-vassoio" role="group" aria-label="Forme di partenza">
            {FORME.map((f) => (
              <button key={f.id} type="button" className="ed-cella" onClick={() => aggiungiFormaQui(f)}>
                <Anteprima forma={f} />
                <span>{f.nome}</span>
              </button>
            ))}
          </div>
        )}
        {vassoio === "costruzioni" && (
          <div className="ed-vassoio" role="group" aria-label="Porte e finestre">
            <button type="button" className="ed-cella" onClick={() => scegliCostruzione("porta")}>
              <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden>
                <line x1="4" y1="40" x2="44" y2="40" stroke={MURO} strokeWidth="4" />
                <line x1="14" y1="40" x2="34" y2="40" stroke="#ffb454" strokeWidth="6" />
                <path d="M14 40 V14 A26 26 0 0 1 34 40" fill="none" stroke="#ffb454" strokeWidth="2" />
              </svg>
              <span>Porta</span>
            </button>
            <button type="button" className="ed-cella" onClick={() => scegliCostruzione("finestra")}>
              <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden>
                <line x1="4" y1="40" x2="44" y2="40" stroke={MURO} strokeWidth="4" />
                <line x1="12" y1="40" x2="36" y2="40" stroke="#5ce1e6" strokeWidth="6" />
                <line x1="12" y1="30" x2="36" y2="30" stroke="#5ce1e6" strokeWidth="2" />
                <line x1="12" y1="20" x2="36" y2="20" stroke="#5ce1e6" strokeWidth="2" />
              </svg>
              <span>Finestra</span>
            </button>
            <p className="ed-nota">
              {selValida?.t === "lato" ? "Tocca per metterla sul muro scelto." : "Tocca, poi tocca il muro dove vuoi metterla."}
            </p>
          </div>
        )}
        {vassoio === "altro" && (
          <div className="ed-vassoio" role="group" aria-label="Altro">
            <button type="button" className="ed-cella ed-larga" onClick={onRileva}>
              <span className="ed-emoji">📐</span>
              <span>Rileva stanza (AR o misure)</span>
            </button>
            <button type="button" className="ed-cella ed-larga" onClick={onDettagli}>
              <span className="ed-emoji">📋</span>
              <span>Misure, riepilogo, PDF</span>
            </button>
          </div>
        )}
        <div className="ed-tabs">
          {(
            [
              ["stanze", "Stanze", "⬚"],
              ["costruzioni", "Costruzioni", "🚪"],
              ["altro", "Altro", "⋯"],
            ] as const
          ).map(([id, nome, icona]) => (
            <button
              key={id}
              type="button"
              className={vassoio === id ? "ed-tab on" : "ed-tab"}
              onClick={() => {
                setPiazza(null);
                setVassoio((x) => (x === id ? null : id));
              }}
            >
              <span className="ed-tab-i">{icona}</span>
              {nome}
            </button>
          ))}
        </div>
      </div>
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
