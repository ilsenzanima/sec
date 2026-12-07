"use client";

import { useRef, useState } from "react";
import { costruisciPiantina, distanza, fmtMetri, fmtMq, sigle, trattoApertura, type Apertura, type Punto } from "@/lib/mappatura/geometria";

// Disegna la piantina in SVG: stanza + quote dei lati + area al centro.
// Se è passato onSposta, gli angoli si possono trascinare con il dito/mouse per correggerli a mano.
// "dubbi" = indici degli angoli presi con tracciamento ridotto (disegnati in arancione).
export default function Piantina({
  punti,
  onSposta,
  dubbi = [],
  aperture = [],
  nome,
  stati,
  spessori,
  onInizio,
  onFine,
  onApertura,
}: {
  punti: Punto[];
  onSposta?: (indice: number, nuovo: Punto) => void;
  dubbi?: number[];
  aperture?: Apertura[];
  nome?: string;
  // stato di ogni lato: "verificata" = misurata col metro (verde), "abbozzata" = a occhio (tratteggiato)
  stati?: ("abbozzata" | "verificata")[];
  // spessore (m) del muro di ogni lato: disegnato in scala (almeno 4 px)
  spessori?: number[];
  // chiamata quando inizia un trascinamento (serve a raggruppare le modifiche per "Annulla")
  onInizio?: () => void;
  // chiamata quando il trascinamento finisce (il progetto ricontrolla i muri condivisi)
  onFine?: () => void;
  // trascinando una porta/finestra: nuovo centro in metri (coordinate della stanza); si aggancia al lato più vicino
  onApertura?: (id: number, centro: Punto) => void;
}) {
  const L = 600;
  const A = 460;
  // Durante il trascinamento la rotazione resta bloccata, così la stanza non "gira" sotto il dito
  const [drag, setDrag] = useState<{
    i: number;
    px: Punto[];
    metri: Punto[];
    scala: number;
    rot: number;
    apertura?: { id: number; centro: Punto; da: Punto }; // trascinamento di una porta/finestra
  } | null>(null);
  const p = costruisciPiantina(punti, L, A, 0.06, 18, drag?.rot);
  const centro = {
    x: p.punti.reduce((s, q) => s + q.x, 0) / p.punti.length,
    y: p.punti.reduce((s, q) => s + q.y, 0) / p.punti.length,
  };

  // le aperture "ereditate" dal muro in comune (id negativo) si vedono ma non si numerano né si trascinano
  const sig = sigle(aperture.filter((a) => a.id >= 0));
  const svgRef = useRef<SVGSVGElement>(null);
  // Durante il trascinamento si usa lo stato di partenza come riferimento (così il calcolo non "scappa")

  function inizia(i: number, e: React.PointerEvent) {
    if (!onSposta || !(p.scala > 0)) return;
    svgRef.current?.setPointerCapture(e.pointerId);
    onInizio?.();
    setDrag({ i, px: p.punti.map((q) => ({ ...q })), metri: punti.map((q) => ({ ...q })), scala: p.scala, rot: p.rot });
  }
  function puntoSvg(e: React.PointerEvent): Punto | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM()?.inverse();
    return m ? pt.matrixTransform(m) : null;
  }
  function iniziaApertura(a: Apertura, e: React.PointerEvent) {
    if (!onApertura || !(p.scala > 0)) return;
    const da = puntoSvg(e);
    const A = punti[a.lato];
    const B = punti[(a.lato + 1) % punti.length];
    const len = distanza(A, B);
    if (!da || !(len > 0)) return;
    svgRef.current?.setPointerCapture(e.pointerId);
    onInizio?.();
    const m = a.posizione + a.larghezza / 2;
    const centro = { x: A.x + ((B.x - A.x) * m) / len, y: A.y + ((B.y - A.y) * m) / len };
    setDrag({ i: -1, px: [], metri: [], scala: p.scala, rot: p.rot, apertura: { id: a.id, centro, da } });
  }
  function fine() {
    if (drag) onFine?.();
    setDrag(null);
  }
  function muovi(e: React.PointerEvent) {
    if (!drag) return;
    const q = puntoSvg(e);
    if (!q) return;
    if (drag.apertura) {
      if (!onApertura) return;
      const dx = (q.x - drag.apertura.da.x) / drag.scala;
      const dy = (q.y - drag.apertura.da.y) / drag.scala;
      const c = Math.cos(drag.rot);
      const sn = Math.sin(drag.rot);
      onApertura(drag.apertura.id, { x: drag.apertura.centro.x + dx * c + dy * sn, y: drag.apertura.centro.y - dx * sn + dy * c });
      return;
    }
    if (!onSposta) return;
    // lo spostamento sullo schermo va riportato nel riferimento originale (rotazione inversa)
    const dx = (q.x - drag.px[drag.i].x) / drag.scala;
    const dy = (q.y - drag.px[drag.i].y) / drag.scala;
    const c = Math.cos(drag.rot);
    const sn = Math.sin(drag.rot);
    onSposta(drag.i, {
      x: drag.metri[drag.i].x + dx * c + dy * sn,
      y: drag.metri[drag.i].y - dx * sn + dy * c,
    });
  }

  // Colori dello stile "da progetto" (sfondo scuro, muri chiari e spessi)
  const MURO = "#c9d4ff";
  const SFONDO = "#0b1020";
  const poli = p.punti.map((q) => `${q.x},${q.y}`).join(" ");
  const etichetta = (nome ?? "").trim().toUpperCase() || "STANZA";

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${L} ${A}`}
      className="piantina"
      role="img"
      aria-label="Piantina della stanza"
      onPointerMove={muovi}
      onPointerUp={fine}
      onPointerCancel={fine}
    >
      <defs>
        {/* griglia sottile da foglio di progetto */}
        <pattern id="griglia" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M20 0H0V20" fill="none" stroke="#1a2444" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width={L} height={A} fill="url(#griglia)" />
      {/* pavimento */}
      <polygon points={poli} fill="#141c3a" />
      {/* muri: lo spessore reale in scala (almeno 4 px); i lati condivisi hanno lo stesso muro */}
      {p.punti.map((q, i) => {
        const r = p.punti[(i + 1) % p.punti.length];
        const sp = spessori?.[i];
        const w = sp ? Math.max(4, sp * p.scala) : 9;
        return (
          <g key={`muro${i}`} style={{ pointerEvents: "none" }}>
            <line x1={q.x} y1={q.y} x2={r.x} y2={r.y} stroke={MURO} strokeWidth={w} strokeLinecap="square" />
            <line x1={q.x} y1={q.y} x2={r.x} y2={r.y} stroke={SFONDO} strokeWidth={1.5} opacity={0.55} />
          </g>
        );
      })}
      {/* stato dei lati: verde pieno = verificata, viola tratteggiato = abbozzata */}
      {stati &&
        p.punti.map((q, i) => {
          const r = p.punti[(i + 1) % p.punti.length];
          const ok = stati[i] === "verificata";
          return (
            <line
              key={`stato${i}`}
              x1={q.x}
              y1={q.y}
              x2={r.x}
              y2={r.y}
              stroke={ok ? "#5be3a0" : "#8f7df5"}
              strokeWidth={ok ? 4 : 3}
              strokeDasharray={ok ? undefined : "7 6"}
              strokeLinecap="round"
              style={{ pointerEvents: "none" }}
            />
          );
        })}
      {/* porte (arco di apertura) e finestre (doppia linea): disegnate sul muro */}
      {aperture.map((a) => {
        const A = p.punti[a.lato];
        const B = p.punti[(a.lato + 1) % p.punti.length];
        const lungh = p.lati[a.lato]?.lunghezza ?? 0;
        if (!A || !B) return null;
        const [t0, t1] = trattoApertura(a, lungh);
        if (t1 <= t0) return null;
        const x0 = A.x + (B.x - A.x) * t0, y0 = A.y + (B.y - A.y) * t0;
        const x1 = A.x + (B.x - A.x) * t1, y1 = A.y + (B.y - A.y) * t1;
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        const w = Math.hypot(x1 - x0, y1 - y0);
        const ux = (x1 - x0) / (w || 1), uy = (y1 - y0) / (w || 1);
        // normale rivolta verso l'interno della stanza
        let nx = -uy, ny = ux;
        if ((centro.x - mx) * nx + (centro.y - my) * ny < 0) { nx = -nx; ny = -ny; }
        const porta = a.tipo === "porta";
        const passaggio = a.tipo === "passaggio";
        const colore = porta ? "#ffb454" : passaggio ? "#c78bff" : "#5ce1e6";
        return (
          <g key={a.id}>
            {onApertura && a.id >= 0 && (
              // zona più larga per afferrare l'apertura col dito e trascinarla su un altro punto del muro
              <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="transparent" strokeWidth={26} strokeLinecap="round" style={{ cursor: "grab", touchAction: "none" }} onPointerDown={(e) => iniziaApertura(a, e)} />
            )}
            <g style={{ pointerEvents: "none" }}>
            {/* apertura nel muro */}
            <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="#141c3a" strokeWidth={Math.max(11, (spessori?.[a.lato] ?? 0) * p.scala + 2)} />
            {porta ? (
              <>
                {/* anta aperta a 90° + arco */}
                <line x1={x0} y1={y0} x2={x0 + nx * w} y2={y0 + ny * w} stroke="#ffb454" strokeWidth={3} strokeLinecap="round" />
                <path d={`M ${x1} ${y1} A ${w} ${w} 0 0 ${nx * uy - ny * ux > 0 ? 0 : 1} ${x0 + nx * w} ${y0 + ny * w}`} fill="none" stroke="#ffb454" strokeWidth={1.5} strokeDasharray="4 3" />
              </>
            ) : passaggio ? (
              <>
                {/* foro passaggio: muro interrotto, due stipiti e linea tratteggiata */}
                <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="#c78bff" strokeWidth={1.5} strokeDasharray="5 4" />
                <line x1={x0 - nx * 6} y1={y0 - ny * 6} x2={x0 + nx * 6} y2={y0 + ny * 6} stroke="#c78bff" strokeWidth={2.5} />
                <line x1={x1 - nx * 6} y1={y1 - ny * 6} x2={x1 + nx * 6} y2={y1 + ny * 6} stroke="#c78bff" strokeWidth={2.5} />
              </>
            ) : (
              <>
                <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="#5ce1e6" strokeWidth={9} />
                <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="#141c3a" strokeWidth={5} />
                <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="#5ce1e6" strokeWidth={1.5} />
              </>
            )}
            <text x={mx + nx * 18} y={my + ny * 18} textAnchor="middle" dominantBaseline="middle" fontSize={11} fontWeight={700} fill={colore} letterSpacing={1}>
              {sig[a.id]}
            </text>
            </g>
          </g>
        );
      })}
      {p.punti.map((q, i) => (
        <g key={i}>
          <circle cx={q.x} cy={q.y} r={dubbi.includes(i) ? 7 : 5} fill={dubbi.includes(i) ? "#ffb454" : "#8f7df5"} stroke={SFONDO} strokeWidth={2} />
          <text x={q.x} y={q.y} dx={q.x < centro.x ? -16 : 16} dy={q.y < centro.y ? -14 : 20} textAnchor="middle" fontSize={10} fill="#6f7ba6" style={{ pointerEvents: "none" }}>
            {i + 1}
          </text>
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
          fontSize={13}
          fill={stati?.[i] === "verificata" ? "#5be3a0" : "#9aa4c7"}
          style={{ pointerEvents: "none" }}
        >
          {fmtMetri(l.lunghezza)}{stati ? (stati[i] === "verificata" ? " ✓" : " ~") : ""}
        </text>
      ))}
      {/* etichetta stanza in maiuscolo sottile + area */}
      <text x={centro.x} y={centro.y - 10} textAnchor="middle" dominantBaseline="middle" fontSize={13} fontWeight={300} letterSpacing={4} fill="#b4a8ff" style={{ pointerEvents: "none" }}>
        {etichetta}
      </text>
      <text x={centro.x} y={centro.y + 14} textAnchor="middle" dominantBaseline="middle" fontSize={18} fontWeight={600} fill="#e9ecfa" style={{ pointerEvents: "none" }}>
        {fmtMq(p.area)}
      </text>
    </svg>
  );
}
