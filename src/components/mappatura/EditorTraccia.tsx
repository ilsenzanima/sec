"use client";

import { useMemo, useState } from "react";
import { chiudiTraccia, percorso, type PassoTraccia } from "@/lib/mappatura/traccia";
import { fmtMetri } from "@/lib/mappatura/geometria";

// Tracciamento continuo a mano: tastierino per le quote e tre pulsanti (dritto, destra, sinistra).
// Il primo muro va verso destra sullo schermo; dopo ogni punto si sceglie come girare per il muro dopo.

export default function EditorTraccia({
  unita,
  partenza,
  onCrea,
  onChiudi,
}: {
  unita: string;
  partenza: string; // dove parte il tracciato (a parole)
  onCrea: (passi: PassoTraccia[]) => string | null; // null = fatto, altrimenti il messaggio di errore
  onChiudi: () => void;
}) {
  const k = unita === "cm" ? 100 : 1;
  const [passi, setPassi] = useState<PassoTraccia[]>([]);
  const [testo, setTesto] = useState("");
  const [tipo, setTipo] = useState<"angolo" | "riferimento">("angolo");
  const [gradi, setGradi] = useState("90");
  const [errore, setErrore] = useState<string | null>(null);

  const valore = parseFloat(testo.replace(",", ".")) / k;
  const valido = Number.isFinite(valore) && valore > 0;
  const gr = Math.min(Math.max(parseFloat(gradi.replace(",", ".")) || 90, 1), 179);
  const { punti, angoloFinale } = useMemo(() => percorso(passi), [passi]);

  const tasto = (c: string) => {
    setErrore(null);
    if (c === "⌫") return setTesto((t) => t.slice(0, -1));
    if (c === "," && (testo.includes(",") || testo === "")) return setTesto((t) => (t === "" ? "0," : t));
    setTesto((t) => (t.length < 8 ? t + c : t));
  };

  // aggiunge il muro scritto e sceglie come girare dopo (dritto, destra, sinistra)
  const avanti = (svolta: number) => {
    if (!valido) return setErrore("Scrivi prima la quota del muro.");
    setPassi((p) => [...p, { lunghezza: valore, tipo, svolta: tipo === "riferimento" ? 0 : svolta }]);
    setTesto("");
    setTipo("angolo");
    setErrore(null);
  };

  const chiudi = () => {
    // se c'è una quota scritta, è l'ultimo muro
    const finali = valido ? [...passi, { lunghezza: valore, tipo: "angolo" as const, svolta: 0 }] : passi;
    const test = chiudiTraccia(finali);
    if (test.errore) return setErrore(test.errore);
    const e = onCrea(finali);
    if (e) setErrore(e);
  };

  // disegno dall'alto, adattato
  const W = 300;
  const H = 170;
  const xs = punti.map((p) => p.x);
  const ys = punti.map((p) => p.y);
  const minX = Math.min(...xs, 0) - 0.3;
  const maxX = Math.max(...xs, 0.5) + 0.3;
  const minY = Math.min(...ys, 0) - 0.3;
  const maxY = Math.max(...ys, 0.5) + 0.3;
  const sc = Math.min(W / (maxX - minX), H / (maxY - minY));
  const q = (p: { x: number; y: number }) => ({ x: (p.x - minX) * sc + (W - (maxX - minX) * sc) / 2, y: (p.y - minY) * sc + (H - (maxY - minY) * sc) / 2 });
  const ultimo = q(punti[punti.length - 1]);
  const dirRad = (angoloFinale * Math.PI) / 180;

  return (
    <div className="ed-modale" onPointerDown={(e) => e.target === e.currentTarget && onChiudi()}>
      <div className="ed-scheda ed-traccia" role="dialog" aria-label="Tracciamento con le quote">
        <div className="ed-scheda-titolo">
          <span className="ed-scheda-ico">✏️</span>
          <strong>Traccia con le quote</strong>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="ed-traccia-svg">
          <polyline points={punti.map((p) => { const t = q(p); return `${t.x},${t.y}`; }).join(" ")} fill="none" stroke="#6b58e8" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
          {punti.length > 2 && <line x1={ultimo.x} y1={ultimo.y} x2={q(punti[0]).x} y2={q(punti[0]).y} stroke="#b9b2f5" strokeWidth={1.5} strokeDasharray="4 4" />}
          {punti.map((p, i) => {
            const t = q(p);
            const rif = i > 0 && passi[i - 1].tipo === "riferimento";
            return rif ? <rect key={i} x={t.x - 4} y={t.y - 4} width={8} height={8} transform={`rotate(45 ${t.x} ${t.y})`} fill="#ffb454" /> : <circle key={i} cx={t.x} cy={t.y} r={i === 0 ? 6 : 4.5} fill={i === 0 ? "#1f9d6b" : "#6b58e8"} />;
          })}
          {/* freccia: dove continuerebbe il prossimo muro */}
          <line x1={ultimo.x} y1={ultimo.y} x2={ultimo.x + Math.cos(dirRad) * 26} y2={ultimo.y + Math.sin(dirRad) * 26} stroke="#e8744f" strokeWidth={3} strokeLinecap="round" />
          <circle cx={ultimo.x + Math.cos(dirRad) * 26} cy={ultimo.y + Math.sin(dirRad) * 26} r={4} fill="#e8744f" />
        </svg>
        <p className="ed-nota" style={{ margin: 0 }}>
          Parti da {partenza}. {passi.length === 0 ? "Il primo muro va verso destra." : `${passi.length} ${passi.length === 1 ? "punto" : "punti"} · ultimo muro ${fmtMetri(passi[passi.length - 1].lunghezza)}.`}
        </p>

        <div className="ed-traccia-quota">
          <span>{testo || "0"}</span>
          <em>{unita}</em>
        </div>
        <div className="ed-tastierino">
          {["7", "8", "9", "4", "5", "6", "1", "2", "3", ",", "0", "⌫"].map((c) => (
            <button key={c} type="button" onClick={() => tasto(c)}>{c}</button>
          ))}
        </div>

        <div className="ed-scelta">
          <button type="button" className={tipo === "angolo" ? "on" : ""} onClick={() => setTipo("angolo")}>Angolo</button>
          <button type="button" className={tipo === "riferimento" ? "on" : ""} onClick={() => setTipo("riferimento")}>◆ Punto di riferimento</button>
        </div>

        {tipo === "angolo" ? (
          <>
            <div className="ed-traccia-dir">
              <button type="button" onClick={() => avanti(-gr)}>↰ Sinistra</button>
              <button type="button" onClick={() => avanti(0)}>↑ Dritto</button>
              <button type="button" onClick={() => avanti(gr)}>Destra ↱</button>
            </div>
            <label className="ed-num">
              <span>Gradi della svolta</span>
              <div>
                <input inputMode="decimal" value={gradi} onChange={(e) => setGradi(e.target.value)} onFocus={(e) => e.target.select()} />
                <em>°</em>
              </div>
            </label>
          </>
        ) : (
          <div className="ed-traccia-dir">
            <button type="button" onClick={() => avanti(0)}>Aggiungi punto di riferimento</button>
          </div>
        )}

        {errore && <p className="ed-nota" style={{ color: "#c0392b", margin: 0 }}>{errore}</p>}
        <div className="ed-scheda-azioni">
          <button type="button" className="ed-b" onClick={() => { setPassi((p) => p.slice(0, -1)); setErrore(null); }} disabled={!passi.length}>
            ↶ Annulla muro
          </button>
          <button type="button" className="ed-b" onClick={onChiudi}>Esci</button>
          <button type="button" className="ed-b ed-ok" onClick={chiudi} disabled={passi.length + (valido ? 1 : 0) < 2}>
            Chiudi stanza
          </button>
        </div>
      </div>
    </div>
  );
}
