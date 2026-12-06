import { costruisciPiantina, fmtMetri, fmtMq, type Punto } from "@/lib/mappatura/geometria";

// Disegna la piantina in SVG: stanza + quote dei lati + area al centro
export default function Piantina({ punti }: { punti: Punto[] }) {
  const L = 600;
  const A = 460;
  const p = costruisciPiantina(punti, L, A, 70, 18);
  const centro = {
    x: p.punti.reduce((s, q) => s + q.x, 0) / p.punti.length,
    y: p.punti.reduce((s, q) => s + q.y, 0) / p.punti.length,
  };

  return (
    <svg viewBox={`0 0 ${L} ${A}`} className="piantina" role="img" aria-label="Piantina della stanza">
      <polygon
        points={p.punti.map((q) => `${q.x},${q.y}`).join(" ")}
        fill="#e8f0ff"
        stroke="#2563eb"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      {p.punti.map((q, i) => (
        <circle key={i} cx={q.x} cy={q.y} r={4} fill="#2563eb" />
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
        >
          {fmtMetri(l.lunghezza)}
        </text>
      ))}
      <text x={centro.x} y={centro.y} textAnchor="middle" dominantBaseline="middle" fontSize={20} fontWeight={700} fill="#1c2530">
        {fmtMq(p.area)}
      </text>
    </svg>
  );
}
