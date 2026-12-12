"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { distanza, fmtMetri } from "@/lib/mappatura/geometria";
import { puntiMondo, numeriStanze, type Progetto } from "@/lib/mappatura/progetto";
import { elencoPiani, pianoDi } from "@/lib/mappatura/piani";
import { caricaProgetto } from "@/lib/mappatura/progetti-online";

// Vista «Calcolo materiali» di una planimetria: SOLO LETTURA, misure fisse (quelle rilevate).
// Si seleziona un muro e compare «+ Controparete»: il calcolo parte con le misure del muro e le sue porte/finestre.
// Per correggere le misure si torna all'editor con «Modifica rilievo».
export default function VistaPlanimetria({ progettoId, planimetriaId }: { progettoId: string; planimetriaId: string }) {
  const [dati, setDati] = useState<{ nome: string; prog: Progetto } | null | undefined>(undefined);
  const [errore, setErrore] = useState<string | null>(null);
  const [pianoSel, setPianoSel] = useState<string>("");
  const [sel, setSel] = useState<{ stanza: string; lato: number } | null>(null);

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
    return { x0, y0, w: Math.max(...pts.map((p) => p.x)) + m - x0, h: Math.max(...pts.map((p) => p.y)) + m - y0 };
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

  // Muro scelto: misure da passare al calcolo (metri)
  const stanzaSel = sel ? stanze.find((s) => s.id === sel.stanza) : undefined;
  let href: string | null = null;
  let descrizione = "";
  if (stanzaSel && sel) {
    const pm = puntiMondo(stanzaSel);
    const lungh = distanza(pm[sel.lato], pm[(sel.lato + 1) % pm.length]);
    const altezza = stanzaSel.altezza ?? 0;
    // Porte e finestre di quel muro (varchi e punti di riferimento non si detraggono)
    const ap = stanzaSel.aperture
      .filter((a) => a.lato === sel.lato && (a.tipo === "porta" || a.tipo === "finestra") && a.larghezza > 0)
      .map((a) => `${a.tipo}:${a.larghezza.toFixed(2)}:${(a.altezza ?? (a.tipo === "porta" ? 2.1 : 1.2)).toFixed(2)}:${(a.davanzale ?? 0.9).toFixed(2)}`);
    const q = new URLSearchParams({ progetto: progettoId, larghezza: lungh.toFixed(2) });
    if (altezza > 0) q.set("altezza", altezza.toFixed(2));
    if (ap.length) q.set("aperture", ap.join("|"));
    href = `/lastre/controparete?${q.toString()}`;
    descrizione = `${stanzaSel.nome.trim() || "Stanza"}, muro ${sel.lato + 1}: lungo ${fmtMetri(lungh)}, altezza ${altezza > 0 ? fmtMetri(altezza) : "non indicata (la scegli nel calcolo)"}${ap.length ? `, ${ap.length} ${ap.length === 1 ? "apertura" : "aperture"}` : ""}.`;
  }

  return (
    <>
      <p className="small" style={{ margin: 0 }}><Link href={`/progetti/${progettoId}`}>← Torna al progetto</Link></p>
      <div className="testata">
        <div>
          <h1>{dati.nome}</h1>
          <p className="muted">Calcolo materiali. Le misure rilevate sono fisse: tocca un muro per sceglierlo.</p>
        </div>
        <Link href={`/mappatura-stanza/${planimetriaId}`} className="piccolo" style={{ padding: ".6rem .75rem", borderRadius: 12, background: "var(--surf2)", fontSize: ".85rem" }}>
          Modifica rilievo
        </Link>
      </div>

      <div className="card stack">
        {piani.length > 1 && (
          <label>
            Piano
            <select value={piano} onChange={(e) => { setPianoSel(e.target.value); setSel(null); }}>
              {piani.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </label>
        )}

        {vista ? (
          <svg viewBox={`${vista.x0} ${vista.y0} ${vista.w} ${vista.h}`} className="piantina" role="img" aria-label="Planimetria">
            {(prog.linee ?? []).filter((l) => pianoDi(prog, l) === piano).map((l) => (
              <line key={l.id} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke="#9aa4c7" strokeWidth={Math.max(l.spessore, 0.04)} strokeLinecap="round" />
            ))}
            {stanze.map((s) => {
              const p = puntiMondo(s);
              const cx = p.reduce((t, q) => t + q.x, 0) / p.length;
              const cy = p.reduce((t, q) => t + q.y, 0) / p.length;
              const fs = Math.max(Math.min(vista.w, vista.h) / 22, 0.12);
              return (
                <g key={s.id}>
                  <polygon points={p.map((q) => `${q.x},${q.y}`).join(" ")} fill="rgba(143,125,245,.14)" stroke="#b4a8ff" strokeWidth={0.06} strokeLinejoin="round" />
                  {p.map((q, i) => {
                    const n = p[(i + 1) % p.length];
                    const mx = (q.x + n.x) / 2, my = (q.y + n.y) / 2;
                    const dx = mx - cx, dy = my - cy, d = Math.hypot(dx, dy) || 1;
                    const scelto = sel?.stanza === s.id && sel.lato === i;
                    return (
                      <g key={i}>
                        {scelto && <line x1={q.x} y1={q.y} x2={n.x} y2={n.y} stroke="#ffd479" strokeWidth={0.16} strokeLinecap="round" />}
                        {/* fascia larga e trasparente: facile da toccare con il dito */}
                        <line className="muro-sel" x1={q.x} y1={q.y} x2={n.x} y2={n.y} stroke="transparent" strokeWidth={Math.max(fs * 1.2, 0.3)} onClick={() => setSel({ stanza: s.id, lato: i })} />
                        <text x={mx + (dx / d) * fs * 0.9} y={my + (dy / d) * fs * 0.9} fontSize={fs * 0.8} fill={scelto ? "#ffd479" : "#9aa4c7"} textAnchor="middle" dominantBaseline="middle" pointerEvents="none">
                          {fmtMetri(distanza(q, n))}
                        </text>
                      </g>
                    );
                  })}
                  <text x={cx} y={cy} fontSize={fs} fill="#e9ecfa" textAnchor="middle" dominantBaseline="middle" fontWeight={700} pointerEvents="none">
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

      <div className="card stack" style={{ marginTop: "1rem" }}>
        {href ? (
          <>
            <p style={{ margin: 0 }}>{descrizione}</p>
            <div className="riga-lato">
              <Link href={href} className="piccolo" style={{ padding: ".6rem .75rem", borderRadius: 12, background: "var(--accento)", color: "#fff", fontSize: ".85rem" }}>
                + Controparete
              </Link>
              <button type="button" className="secondary piccolo" onClick={() => setSel(null)}>Deseleziona</button>
            </div>
          </>
        ) : (
          <p className="muted" style={{ margin: 0 }}>Nessun muro selezionato: toccane uno nel disegno per vedere «+ Controparete».</p>
        )}
      </div>
    </>
  );
}
