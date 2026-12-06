"use client";

import { useRef, useState } from "react";
import { costruisciPiantina, fmtMetri, fmtMq, type Punto } from "@/lib/mappatura/geometria";

// Disegna la piantina in SVG: stanza + quote dei lati + area al centro.
// Se è passato onSposta, gli angoli si possono trascinare con il dito/mouse per correggerli a mano.
// "dubbi" = indici degli angoli presi con tracciamento ridotto (disegnati in arancione).
export default function Piantina({
  punti,
  onSposta,
  dubbi = [],
}: {
  punti: Punto[];
  onSposta?: (indice: number, nuovo: Punto) => void;
  dubbi?: number[];
}) {
  const L = 600;
  const A = 460;
  const p = costruisciPiantina(punti, L, A, 70, 18);
  const centro = {
    x: p.punti.reduce((s, q) => s + q.x, 0) / p.punti.length,
    y: p.punti.reduce((s, q) => s + q.y, 0) / p.punti.length,
  };

  const svgRef = useRef<SVGSVGElement>(null);
  // Durante il trascinamento si usa lo stato di partenza come riferimento (così il calcolo non "scappa")
  const [drag, setDrag] = useState<{ i: number; px: Punto[]; metri: Punto[]; scala: number } | null>(null);

  function inizia(i: number, e: React.PointerEvent) {
    if (!onSposta || !(p.scala > 0)) return;
    svgRef.current?.setPointerCapture(e.pointerId);
    setDrag({ i, px: p.punti.map((q) => ({ ...q })), metri: punti.map((q) => ({ ...q })), scala: p.scala });
  }
  function muovi(e: React.PointerEvent) {
    const svg = svgRef.current;
    if (!drag || !svg || !onSposta) return;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM()?.inverse();
    if (!m) return;
    const q = pt.matrixTransform(m);
    onSposta(drag.i, {
      x: drag.metri[drag.i].x + (q.x - drag.px[drag.i].x) / drag.scala,
      y: drag.metri[drag.i].y + (q.y - drag.px[drag.i].y) / drag.scala,
    });
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${L} ${A}`}
      className="piantina"
      role="img"
      aria-label="Piantina della stanza"
      onPointerMove={muovi}
      onPointerUp={() => setDrag(null)}
      onPointerCancel={() => setDrag(null)}
    >
      <polygon
        points={p.punti.map((q) => `${q.x},${q.y}`).join(" ")}
        fill="#e8f0ff"
        stroke="#2563eb"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      {p.punti.map((q, i) => (
        <g key={i}>
          <circle cx={q.x} cy={q.y} r={dubbi.includes(i) ? 6 : 4} fill={dubbi.includes(i) ? "#f59e0b" : "#2563eb"} />
          {onSposta && (
            // cerchio trasparente più grande: più facile da afferrare col dito
            <circle
              cx={q.x}
              cy={q.y}
              r={18}
              fill="transparent"
              style={{ cursor: "grab", touchAction: "none" }}
              onPointerDown={(e) => inizia(i, e)}
            />
          )}
        </g>
      ))}
      {p.lati.map((l, i) => (
        <text
          key={i}
          x={l.testo.x}
          y={l.testo.y}
          transform={`rotate(${l.testo.angolo} ${l.testo.x} ${l.testo.y})`}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={14}
          fill="#1c2530"
          style={{ pointerEvents: "none" }}
        >
          {fmtMetri(l.lunghezza)}
        </text>
      ))}
      <text x={centro.x} y={centro.y} textAnchor="middle" dominantBaseline="middle" fontSize={20} fontWeight={700} fill="#1c2530" style={{ pointerEvents: "none" }}>
        {fmtMq(p.area)}
      </text>
    </svg>
  );
}
