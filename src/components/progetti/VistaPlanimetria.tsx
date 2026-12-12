"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { area, distanza, fmtMetri, fmtMq } from "@/lib/mappatura/geometria";
import { puntiMondo, numeriStanze, type Progetto } from "@/lib/mappatura/progetto";
import { elencoPiani, pianoDi } from "@/lib/mappatura/piani";
import { caricaProgetto } from "@/lib/mappatura/progetti-online";

// Seconda vista della planimetria dentro un progetto: SOLO LETTURA, misure fisse (quelle rilevate).
// Qui non si modifica la forma: si passa alle fasi successive (disegno, poi calcolo di pareti, contropareti e controsoffitti).
// Per correggere le misure si torna all'editor con «Modifica rilievo».
export default function VistaPlanimetria({ progettoId, planimetriaId }: { progettoId: string; planimetriaId: string }) {
  const [dati, setDati] = useState<{ nome: string; prog: Progetto } | null | undefined>(undefined);
  const [errore, setErrore] = useState<string | null>(null);
  const [pianoSel, setPianoSel] = useState<string>("");
  const [stanzaId, setStanzaId] = useState("");
  const [lato, setLato] = useState(0);

  useEffect(() => {
    caricaProgetto(planimetriaId)
      .then((r) => setDati(r ? { nome: r.nome, prog: r.dati } : null))
      .catch((e) => {
        setErrore((e as Error).message);
        setDati(null);
      });
  }, [planimetriaId]);

  const prog = dati?.prog;
  const piani = useMemo(() => (prog ? elencoPiani(prog) : []), [prog]);
  const piano = pianoSel || piani[0]?.id || "";
  const stanze = useMemo(() => (prog ? prog.stanze.filter((s) => pianoDi(prog, s) === piano) : []), [prog, piano]);
  const numeri = useMemo(() => (prog ? numeriStanze(prog) : {}), [prog]);
  const stanza = stanze.find((s) => s.id === stanzaId) ?? stanze[0];

  // Riquadro che contiene tutto il disegno (metri)
  const vista = useMemo(() => {
    const pts = [
      ...stanze.flatMap(puntiMondo),
      ...(prog?.linee ?? []).filter((l) => pianoDi(prog!, l) === piano).flatMap((l) => [l.a, l.b]),
    ];
    if (pts.length === 0) return null;
    const m = 0.8;
    const x0 = Math.min(...pts.map((p) => p.x)) - m;
    const y0 = Math.min(...pts.map((p) => p.y)) - m;
    const x1 = Math.max(...pts.map((p) => p.x)) + m;
    const y1 = Math.max(...pts.map((p) => p.y)) + m;
    return { x0, y0, w: x1 - x0, h: y1 - y0 };
  }, [stanze, prog, piano]);

  if (dati === undefined) return <p className="muted">Carico la planimetria…</p>;
  if (!dati || !prog)
    return (
      <>
        {errore && <p className="error">{errore}</p>}
        <p className="muted">Planimetria non trovata.</p>
        <Link href={`/progetti/${progettoId}`}>← Torna al progetto</Link>
      </>
    );

  // Misure da passare ai calcolatori (metri, dalla stanza scelta)
  const pm = stanza ? puntiMondo(stanza) : [];
  const latoLungh = stanza && pm.length ? distanza(pm[lato % pm.length], pm[(lato + 1) % pm.length]) : 0;
  const altezza = stanza?.altezza ?? 0;
  // Rettangolo che racchiude la stanza, allineato al primo lato
  let largBox = 0;
  let lungBox = 0;
  if (pm.length > 2) {
    const rot = -Math.atan2(pm[1].y - pm[0].y, pm[1].x - pm[0].x);
    const r = pm.map((p) => ({ x: p.x * Math.cos(rot) - p.y * Math.sin(rot), y: p.x * Math.sin(rot) + p.y * Math.cos(rot) }));
    largBox = Math.max(...r.map((p) => p.x)) - Math.min(...r.map((p) => p.x));
    lungBox = Math.max(...r.map((p) => p.y)) - Math.min(...r.map((p) => p.y));
  }
  const qs = (o: Record<string, number>) => {
    const q = new URLSearchParams({ progetto: progettoId });
    Object.entries(o).forEach(([k, v]) => v > 0 && q.set(k, v.toFixed(2)));
    return q.toString();
  };

  return (
    <>
      <p className="small" style={{ margin: 0 }}><Link href={`/progetti/${progettoId}`}>← Torna al progetto</Link></p>
      <h1>{dati.nome}</h1>
      <p className="muted">Planimetria in sola lettura: le misure rilevate sono fisse. Da qui si passa alle fasi successive.</p>

      <div className="card stack">
        <div className="riga-lato">
          <Link href={`/mappatura-stanza/${planimetriaId}`} className="secondary" style={{ padding: ".6rem .75rem", borderRadius: 12, background: "var(--surf2)" }}>
            Modifica rilievo
          </Link>
          {piani.length > 1 && (
            <label>
              Piano
              <select value={piano} onChange={(e) => { setPianoSel(e.target.value); setStanzaId(""); setLato(0); }}>
                {piani.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
          )}
        </div>

        {vista ? (
          <svg viewBox={`${vista.x0} ${vista.y0} ${vista.w} ${vista.h}`} className="piantina" role="img" aria-label="Planimetria">
            {(prog.linee ?? []).filter((l) => pianoDi(prog, l) === piano).map((l) => (
              <line key={l.id} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke="#9aa4c7" strokeWidth={Math.max(l.spessore, 0.04)} strokeLinecap="round" />
            ))}
            {stanze.map((s) => {
              const p = puntiMondo(s);
              const cx = p.reduce((t, q) => t + q.x, 0) / p.length;
              const cy = p.reduce((t, q) => t + q.y, 0) / p.length;
              const sel = s.id === stanza?.id;
              const fs = Math.max(Math.min(vista.w, vista.h) / 22, 0.12);
              return (
                <g key={s.id} onClick={() => { setStanzaId(s.id); setLato(0); }} style={{ cursor: "pointer" }}>
                  <polygon points={p.map((q) => `${q.x},${q.y}`).join(" ")} fill={sel ? "rgba(143,125,245,.35)" : "rgba(143,125,245,.12)"} stroke="#b4a8ff" strokeWidth={0.06} strokeLinejoin="round" />
                  {p.map((q, i) => {
                    const n = p[(i + 1) % p.length];
                    const mx = (q.x + n.x) / 2, my = (q.y + n.y) / 2;
                    // quota spostata verso l'esterno rispetto al centro stanza
                    const dx = mx - cx, dy = my - cy, d = Math.hypot(dx, dy) || 1;
                    return (
                      <text key={i} x={mx + (dx / d) * fs * 0.9} y={my + (dy / d) * fs * 0.9} fontSize={fs * 0.8} fill={sel && i === lato ? "#ffd479" : "#9aa4c7"} textAnchor="middle" dominantBaseline="middle">
                        {fmtMetri(distanza(q, n))}
                      </text>
                    );
                  })}
                  <text x={cx} y={cy} fontSize={fs} fill="#e9ecfa" textAnchor="middle" dominantBaseline="middle" fontWeight={700}>
                    {numeri[s.id]} · {s.nome.trim() || "Stanza"}
                  </text>
                </g>
              );
            })}
          </svg>
        ) : (
          <p className="muted" style={{ margin: 0 }}>Questa planimetria non ha ancora stanze: aggiungile con «Modifica rilievo».</p>
        )}
      </div>

      {stanza && (
        <div className="card stack" style={{ marginTop: "1rem" }}>
          <h2>Fasi successive</h2>
          <div className="riga-lato">
            <label>
              Stanza
              <select value={stanza.id} onChange={(e) => { setStanzaId(e.target.value); setLato(0); }}>
                {stanze.map((s) => <option key={s.id} value={s.id}>{numeri[s.id]} · {s.nome.trim() || "Stanza"}</option>)}
              </select>
            </label>
            <label>
              Muro
              <select value={lato} onChange={(e) => setLato(Number(e.target.value))}>
                {pm.map((_, i) => <option key={i} value={i}>Muro {i + 1} · {fmtMetri(distanza(pm[i], pm[(i + 1) % pm.length]))}</option>)}
              </select>
            </label>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            {stanza.nome.trim() || "Stanza"}: {fmtMq(area(stanza.punti))}, altezza {altezza > 0 ? fmtMetri(altezza) : "non indicata (la scegli nel calcolo)"}.
          </p>
          <div className="riga-lato">
            <button type="button" className="secondary" disabled title="In arrivo">Disegno (in arrivo)</button>
            <Link href={`/lastre/parete?${qs({ larghezza: latoLungh, altezza })}`} className="secondary" style={{ padding: ".6rem .75rem", borderRadius: 12, background: "var(--surf2)" }}>Calcola parete sul muro</Link>
            <Link href={`/lastre/controparete?${qs({ larghezza: latoLungh, altezza })}`} className="secondary" style={{ padding: ".6rem .75rem", borderRadius: 12, background: "var(--surf2)" }}>Calcola controparete sul muro</Link>
            <Link href={`/lastre/controsoffitto?${qs({ larghezza: largBox, lunghezza: lungBox })}`} className="secondary" style={{ padding: ".6rem .75rem", borderRadius: 12, background: "var(--surf2)" }}>Calcola controsoffitto</Link>
          </div>
          <p className="muted small" style={{ margin: 0 }}>Il controsoffitto usa il rettangolo che racchiude la stanza: per stanze non rettangolari correggi le misure nel calcolo.</p>
        </div>
      )}
    </>
  );
}
