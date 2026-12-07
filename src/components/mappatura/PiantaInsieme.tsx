"use client";

import { useRef, useState } from "react";
import { area, fmtMq, trattoApertura, distanza, type Punto } from "@/lib/mappatura/geometria";
import {
  agganciaPunto,
  agganciaStanza,
  aMondo,
  daMondo,
  TOLLERANZA_COINCIDENZA,
  type Guida,
  type Lato,
  type OpzioniAggancio,
} from "@/lib/mappatura/aggancio";
import {
  normalizzaMuri,
  puntiMondo,
  ruotaStanza,
  spessoreDi,
  spostaPuntoProg,
  spostaStanza,
  type Progetto,
} from "@/lib/mappatura/progetto";

const L = 600;
const A = 460;
const MARGINE = 34;

type Vista = { minX: number; minY: number; scala: number; offX: number; offY: number };

function calcolaVista(prog: Progetto): Vista {
  const tutti = prog.stanze.flatMap(puntiMondo);
  if (tutti.length === 0) return { minX: 0, minY: 0, scala: 50, offX: 0, offY: 0 };
  const xs = tutti.map((p) => p.x);
  const ys = tutti.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(Math.max(...xs) - minX, 0.5);
  const h = Math.max(Math.max(...ys) - minY, 0.5);
  const scala = Math.min((L - 2 * MARGINE) / w, (A - 2 * MARGINE) / h);
  return { minX, minY, scala, offX: (L - w * scala) / 2, offY: (A - h * scala) / 2 };
}

type Drag =
  | {
      tipo: "punto";
      stanza: string;
      i: number;
      vista: Vista;
      p0: Punto; // dove era il dito (mondo)
      v0: Punto; // dove era l'angolo (mondo)
      fissiP: Punto[];
      fissiL: Lato[];
    }
  | {
      tipo: "stanza";
      stanza: string;
      vista: Vista;
      p0: Punto;
      origine0: Punto;
      vertici0: Punto[];
      fissiP: Punto[];
      fissiL: Lato[];
    };

type Raggio = "auto" | "2" | "10";

// Pianta d'insieme: tutte le stanze insieme, ognuna al suo posto. Si trascina una stanza o un suo angolo:
// gli angoli si "agganciano" a quelli delle stanze vicine e i lati sovrapposti diventano un muro condiviso.
export default function PiantaInsieme({
  prog,
  onApplica,
  onInizio,
  onSeleziona,
}: {
  prog: Progetto;
  onApplica: (fn: (p: Progetto) => Progetto, chiave?: string) => void;
  onInizio: () => void;
  onSeleziona: (id: string) => void;
}) {
  const [aggancio, setAggancio] = useState(true);
  const [raggio, setRaggio] = useState<Raggio>("auto");
  const [griglia, setGriglia] = useState(0); // metri, 0 = senza
  const [drag, setDrag] = useState<Drag | null>(null);
  const [guida, setGuida] = useState<Guida>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const vista = drag?.vista ?? calcolaVista(prog);
  const px = (w: Punto): Punto => ({ x: vista.offX + (w.x - vista.minX) * vista.scala, y: vista.offY + (w.y - vista.minY) * vista.scala });

  const selezionata = prog.stanze.find((s) => s.id === prog.corrente) ?? null;

  function opzioni(v: Vista): OpzioniAggancio {
    // "auto": circa 2 cm, ma mai meno di ~8 punti sullo schermo (altrimenti col dito non si aggancia mai)
    const r = raggio === "2" ? 0.02 : raggio === "10" ? 0.1 : Math.max(0.02, 8 / v.scala);
    return { raggio: aggancio ? r : 0, griglia: griglia > 0 ? griglia : null };
  }

  function mondoDa(e: React.PointerEvent, v: Vista): Punto | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM()?.inverse();
    if (!m) return null;
    const q = pt.matrixTransform(m);
    return { x: v.minX + (q.x - v.offX) / v.scala, y: v.minY + (q.y - v.offY) / v.scala };
  }

  function inizia(e: React.PointerEvent, stanzaId: string, i: number | null) {
    const s = prog.stanze.find((x) => x.id === stanzaId);
    const v = calcolaVista(prog);
    const p0 = mondoDa(e, v);
    if (!s || !p0) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    onInizio();
    onSeleziona(stanzaId);

    // punti e lati delle altre stanze a cui ci si può agganciare
    const fissiP: Punto[] = [];
    const fissiL: Lato[] = [];
    const v0 = i === null ? null : aMondo(s, s.punti[i]);
    for (const r of prog.stanze) {
      if (r.id === stanzaId) continue;
      const w = puntiMondo(r);
      // gli angoli già attaccati all'angolo trascinato si muovono con lui: non sono bersagli
      const attaccato = w.map((q) => !!v0 && distanza(q, v0) <= TOLLERANZA_COINCIDENZA);
      w.forEach((q, j) => {
        if (!attaccato[j]) fissiP.push(q);
        const k = (j + 1) % w.length;
        if (!attaccato[j] && !attaccato[k]) fissiL.push([q, w[k]]);
      });
    }
    if (i === null) setDrag({ tipo: "stanza", stanza: stanzaId, vista: v, p0, origine0: { ...s.origine }, vertici0: puntiMondo(s), fissiP, fissiL });
    else setDrag({ tipo: "punto", stanza: stanzaId, i, vista: v, p0, v0: v0 as Punto, fissiP, fissiL });
  }

  function muovi(e: React.PointerEvent) {
    if (!drag) return;
    const pw = mondoDa(e, drag.vista);
    if (!pw) return;
    const o = opzioni(drag.vista);
    if (drag.tipo === "punto") {
      const s = prog.stanze.find((x) => x.id === drag.stanza);
      if (!s) return;
      const voluto = { x: drag.v0.x + (pw.x - drag.p0.x), y: drag.v0.y + (pw.y - drag.p0.y) };
      const r = agganciaPunto(voluto, drag.fissiP, drag.fissiL, o);
      setGuida(r.guida);
      const locale = daMondo(s, r.punto);
      onApplica((p) => spostaPuntoProg(p, drag.stanza, drag.i, locale), "drag");
    } else {
      const dx = pw.x - drag.p0.x;
      const dy = pw.y - drag.p0.y;
      const sposta = drag.vertici0.map((q) => ({ x: q.x + dx, y: q.y + dy }));
      const r = agganciaStanza(sposta, drag.fissiP, drag.fissiL, o);
      setGuida(r.guida);
      const origine = { x: drag.origine0.x + dx + r.dx, y: drag.origine0.y + dy + r.dy };
      onApplica((p) => spostaStanza(p, drag.stanza, origine), "drag");
    }
  }

  function fine() {
    if (!drag) return;
    // a fine trascinamento: riconosce i muri in comune (spezza i lati, li unisce, separa quelli staccati)
    onApplica((p) => normalizzaMuri(p), "drag");
    setDrag(null);
    setGuida(null);
  }

  const MURO = "#c9d4ff";
  const SFONDO = "#0b1020";
  const gradi = (g: number) => (g * Math.PI) / 180;

  return (
    <div className="card stack" style={{ marginTop: "1rem" }}>
      <h2>Pianta d&apos;insieme</h2>
      <p className="muted small" style={{ margin: 0 }}>
        Tocca una stanza per sceglierla, poi trascinala vicino a un&apos;altra: gli angoli si agganciano e i lati
        sovrapposti diventano un muro condiviso (in viola). Trascina un angolo della stanza scelta per sistemarlo:
        il muro condiviso resta attaccato e le porte e finestre seguono il lato.
      </p>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${L} ${A}`}
        className="piantina"
        role="img"
        aria-label="Pianta d'insieme delle stanze"
        onPointerMove={muovi}
        onPointerUp={fine}
        onPointerCancel={fine}
        style={{ touchAction: drag ? "none" : undefined }}
      >
        <defs>
          <pattern id="griglia-insieme" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M20 0H0V20" fill="none" stroke="#1a2444" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={L} height={A} fill="url(#griglia-insieme)" />

        {prog.stanze.map((s) => {
          const w = puntiMondo(s).map(px);
          const sel = s.id === prog.corrente;
          const centro = { x: w.reduce((t, q) => t + q.x, 0) / w.length, y: w.reduce((t, q) => t + q.y, 0) / w.length };
          return (
            <g key={s.id}>
              <polygon
                points={w.map((q) => `${q.x},${q.y}`).join(" ")}
                fill={sel ? "#1b2550" : "#141c3a"}
                style={{ cursor: "grab", touchAction: "none" }}
                onPointerDown={(e) => inizia(e, s.id, null)}
              />
              {w.map((q, i) => {
                const r = w[(i + 1) % w.length];
                const idMuro = s.muri[i];
                const condiviso = prog.stanze.some((x) => x.id !== s.id && x.muri.includes(idMuro));
                const sp = Math.max(2, spessoreDi(prog, idMuro) * vista.scala);
                return (
                  <line
                    key={`m${i}`}
                    x1={q.x}
                    y1={q.y}
                    x2={r.x}
                    y2={r.y}
                    stroke={condiviso ? "#8f7df5" : MURO}
                    strokeWidth={sp}
                    strokeLinecap="square"
                    opacity={sel || condiviso ? 1 : 0.85}
                    style={{ pointerEvents: "none" }}
                  />
                );
              })}
              {s.aperture.map((a) => {
                const P = w[a.lato];
                const Q = w[(a.lato + 1) % w.length];
                if (!P || !Q) return null;
                const lun = distanza(s.punti[a.lato], s.punti[(a.lato + 1) % w.length]);
                const [t0, t1] = trattoApertura(a, lun);
                if (t1 <= t0) return null;
                const sp = Math.max(4, spessoreDi(prog, s.muri[a.lato]) * vista.scala + 2);
                return (
                  <line
                    key={`a${a.id}`}
                    x1={P.x + (Q.x - P.x) * t0}
                    y1={P.y + (Q.y - P.y) * t0}
                    x2={P.x + (Q.x - P.x) * t1}
                    y2={P.y + (Q.y - P.y) * t1}
                    stroke={a.tipo === "porta" ? "#ffb454" : "#5ce1e6"}
                    strokeWidth={sp}
                    style={{ pointerEvents: "none" }}
                  />
                );
              })}
              <text x={centro.x} y={centro.y - 6} textAnchor="middle" dominantBaseline="middle" fontSize={11} letterSpacing={2} fill="#b4a8ff" style={{ pointerEvents: "none" }}>
                {(s.nome.trim() || "Stanza").toUpperCase()}
              </text>
              <text x={centro.x} y={centro.y + 10} textAnchor="middle" dominantBaseline="middle" fontSize={12} fontWeight={600} fill="#e9ecfa" style={{ pointerEvents: "none" }}>
                {fmtMq(area(s.punti))}
              </text>
              {sel &&
                w.map((q, i) => (
                  <g key={`p${i}`}>
                    <circle cx={q.x} cy={q.y} r={5} fill="#8f7df5" stroke={SFONDO} strokeWidth={2} style={{ pointerEvents: "none" }} />
                    <circle cx={q.x} cy={q.y} r={16} fill="transparent" style={{ cursor: "grab", touchAction: "none" }} onPointerDown={(e) => inizia(e, s.id, i)} />
                  </g>
                ))}
            </g>
          );
        })}

        {guida && (
          <circle
            cx={px(guida.punto).x}
            cy={px(guida.punto).y}
            r={9}
            fill="none"
            stroke={guida.tipo === "punto" ? "#5be3a0" : guida.tipo === "lato" ? "#5ce1e6" : "#ffb454"}
            strokeWidth={2}
            style={{ pointerEvents: "none" }}
          />
        )}
      </svg>

      <div className="riga-lato">
        <label className="spunta">
          <input type="checkbox" checked={aggancio} onChange={(e) => setAggancio(e.target.checked)} />
          Aggancio ai punti vicini
        </label>
        <label>
          Raggio di cattura
          <select value={raggio} onChange={(e) => setRaggio(e.target.value as Raggio)} disabled={!aggancio}>
            <option value="auto">Automatico (circa 2 cm, adattato allo schermo)</option>
            <option value="2">Preciso: 2 cm</option>
            <option value="10">Largo: 10 cm</option>
          </select>
        </label>
        <label>
          Griglia
          <select value={griglia} onChange={(e) => setGriglia(Number(e.target.value))}>
            <option value={0}>Nessuna</option>
            <option value={0.05}>5 cm</option>
            <option value={0.1}>10 cm</option>
            <option value={0.5}>50 cm</option>
          </select>
        </label>
      </div>

      {selezionata && (
        <div className="riga-lato" style={{ alignItems: "center" }}>
          <span className="small" style={{ flex: 1 }}>
            Ruota «{selezionata.nome.trim() || "Senza nome"}»
          </span>
          <button type="button" className="secondary piccolo" onClick={() => onApplica((p) => normalizzaMuri(ruotaStanza(p, selezionata.id, -Math.PI / 2)))}>
            ↺ 90°
          </button>
          <button type="button" className="secondary piccolo" onClick={() => onApplica((p) => normalizzaMuri(ruotaStanza(p, selezionata.id, Math.PI / 2)))}>
            ↻ 90°
          </button>
          <button type="button" className="secondary piccolo" onClick={() => onApplica((p) => ruotaStanza(p, selezionata.id, -gradi(1)), "ruota")}>
            −1°
          </button>
          <button type="button" className="secondary piccolo" onClick={() => onApplica((p) => ruotaStanza(p, selezionata.id, gradi(1)), "ruota")}>
            +1°
          </button>
          <button type="button" className="secondary piccolo" onClick={() => onApplica((p) => normalizzaMuri(p))}>
            Controlla muri
          </button>
        </div>
      )}
    </div>
  );
}
