/**
 * Disegni tecnici in SVG generati dai dati del calcolo.
 * Componenti senza stato: ricevono solo numeri, quindi si aggiornano da soli quando l'utente cambia i valori.
 * Tutte le misure in ingresso sono in millimetri.
 */

import { useId } from "react";

const W = 640; // larghezza del viewBox
const COL = "#b45309"; // colore delle quote

const f = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

/* ------------------------------------------------------------------ */
/* Elementi comuni                                                     */
/* ------------------------------------------------------------------ */

function QuotaO({ x1, x2, y, testo, sopra = true }: { x1: number; x2: number; y: number; testo: string; sopra?: boolean }) {
  return (
    <g stroke={COL} fill={COL} strokeWidth={1}>
      <line x1={x1} y1={y} x2={x2} y2={y} />
      <line x1={x1} y1={y - 4} x2={x1} y2={y + 4} />
      <line x1={x2} y1={y - 4} x2={x2} y2={y + 4} />
      <text x={(x1 + x2) / 2} y={sopra ? y - 5 : y + 13} textAnchor="middle" fontSize={11} stroke="none">
        {testo}
      </text>
    </g>
  );
}

function QuotaV({ x, y1, y2, testo, lato = "dx" }: { x: number; y1: number; y2: number; testo: string; lato?: "dx" | "sx" }) {
  return (
    <g stroke={COL} fill={COL} strokeWidth={1}>
      <line x1={x} y1={y1} x2={x} y2={y2} />
      <line x1={x - 4} y1={y1} x2={x + 4} y2={y1} />
      <line x1={x - 4} y1={y2} x2={x + 4} y2={y2} />
      <text x={lato === "dx" ? x + 7 : x - 7} y={(y1 + y2) / 2 + 4} textAnchor={lato === "dx" ? "start" : "end"} fontSize={11} stroke="none">
        {testo}
      </text>
    </g>
  );
}

function Riquadro({ titolo, nota, altezza, children }: { titolo: string; nota?: string; altezza: number; children: React.ReactNode }) {
  return (
    <figure className="disegno">
      <figcaption>
        <strong>{titolo}</strong>
        {nota && <span className="muted"> {nota}</span>}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${altezza}`} role="img" aria-label={titolo} style={{ width: "100%", height: "auto" }}>
        {children}
      </svg>
    </figure>
  );
}

function Tratteggio({ id, colore = "#6b7785" }: { id: string; colore?: string }) {
  return (
    <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="6" stroke={colore} strokeWidth="1" />
    </pattern>
  );
}

/* ------------------------------------------------------------------ */
/* Parete / controparete                                               */
/* ------------------------------------------------------------------ */

export type DatiDisegnoParete = {
  controparete: boolean;
  /** Altezza massima e larghezza totale (rettangolo che contiene la superficie) */
  altezzaMm: number;
  larghezzaMm: number;
  /** Tratti con altezza diversa (soffitto spiovente, trapezio): disegna la sagoma superiore */
  profilo?: { larghezzaMm: number; altezzaMm: number; altezzaFineMm: number }[];
  passoMm: number;
  /** Profondità del sistema: l'anima della guida (mm) */
  animaMm: number;
  /** Lati rivestiti con le lastre (1 o 2) */
  lati?: number;
  /** Montante con la schiena rivolta verso la lastra (49x27): larghezza della schiena e profondità */
  montanteSchiena?: { larghezzaMm: number; profonditaMm: number };
  lanaMm: number; // 0 se non c'è lana
  spessoreLastraMm: number;
  stratiPerLato: number;
  dorsoDorso: boolean;
  interasseFissaggiMm: number;
  riduzioneMontanteMm: number;
  aperture: { tipo: "porta" | "finestra"; larghezzaMm: number; altezzaMm: number; quotaDavanzaleMm: number; quantita: number }[];
};

/** Vista frontale: montanti, guide, fissaggi, aperture. */
export function VistaFrontaleParete(d: DatiDisegnoParete) {
  const id = useId();
  const mx = 120, mt = 50, mr = 200, mb = 55;
  const s = Math.min((W - mx - mr) / d.larghezzaMm, 300 / d.altezzaMm);
  const w = d.larghezzaMm * s;
  const h = d.altezzaMm * s;
  const H = mt + h + mb;
  const guida = Math.max(4, 40 * s); // spessore grafico della guida (ingrandito)
  const x0 = mx;
  const yTop = mt;
  const yBot = mt + h;

  // posizioni dei montanti: ogni passo, più uno a fine parete
  const pos: number[] = [];
  for (let x = 0; x < d.larghezzaMm - 1; x += d.passoMm) pos.push(x);
  pos.push(d.larghezzaMm);
  const ultimoIntervallo = d.larghezzaMm - pos[pos.length - 2];

  // fissaggi guide
  const fiss: number[] = [];
  if (d.interasseFissaggiMm > 0) {
    for (let x = 0; x < d.larghezzaMm - 1; x += d.interasseFissaggiMm) fiss.push(x);
    fiss.push(d.larghezzaMm);
  }

  // aperture, disposte in modo uniforme (la posizione reale non è un dato del calcolo)
  const lista = d.aperture.flatMap((a) => Array.from({ length: Math.max(0, Math.floor(a.quantita)) }, () => a));
  const vani = lista.map((a, i) => {
    const centro = ((i + 1) * d.larghezzaMm) / (lista.length + 1);
    const xa = Math.max(0, Math.min(d.larghezzaMm - a.larghezzaMm, centro - a.larghezzaMm / 2));
    const base = a.tipo === "finestra" ? a.quotaDavanzaleMm : 0;
    return { ...a, xa, base };
  });

  return (
    <Riquadro titolo="Vista frontale" nota={`(montanti ogni ${f(d.passoMm / 10)} cm${vani.length ? "; posizione delle aperture indicativa" : ""})`} altezza={H}>
      <defs>
        <Tratteggio id={`${id}-v`} colore={COL} />
      </defs>
      {/* sagoma superiore se le altezze cambiano */}
      {d.profilo && (
        <polyline
          points={(() => {
            let x = 0;
            const pts: string[] = [];
            for (const t of d.profilo) {
              pts.push(`${x0 + x * s},${yBot - t.altezzaMm * s}`);
              x += t.larghezzaMm;
              pts.push(`${x0 + x * s},${yBot - t.altezzaFineMm * s}`);
            }
            return pts.join(" ");
          })()}
          fill="none"
          stroke="#dc2626"
          strokeWidth={1.6}
          strokeDasharray="6 4"
        />
      )}
      {/* guide */}
      <rect x={x0} y={yTop} width={w} height={guida} fill="#9fb3c8" stroke="#1c2530" strokeWidth={0.8} />
      <rect x={x0} y={yBot - guida} width={w} height={guida} fill="#9fb3c8" stroke="#1c2530" strokeWidth={0.8} />
      {/* montanti */}
      {pos.map((x) => {
        const px = x0 + x * s;
        const dentro = vani.some((v) => x > v.xa && x < v.xa + v.larghezzaMm);
        return (
          <rect key={x} x={px - 2} y={yTop + guida} width={4} height={h - 2 * guida} fill={dentro ? "none" : "#2563eb"} stroke={dentro ? "#c9d0d8" : "#1d4fd8"} strokeDasharray={dentro ? "3 3" : undefined} strokeWidth={0.8} />
        );
      })}
      {/* aperture */}
      {vani.map((v, i) => (
        <g key={i}>
          <rect x={x0 + v.xa * s} y={yBot - (v.base + v.altezzaMm) * s} width={v.larghezzaMm * s} height={v.altezzaMm * s} fill={`url(#${id}-v)`} stroke={COL} strokeWidth={1} opacity={0.55} />
          <text x={x0 + (v.xa + v.larghezzaMm / 2) * s} y={yBot - (v.base + v.altezzaMm / 2) * s + 4} textAnchor="middle" fontSize={10} fill="#1c2530">
            {v.tipo === "porta" ? "porta" : "finestra"} {f(v.larghezzaMm / 10)}×{f(v.altezzaMm / 10)}
          </text>
        </g>
      ))}
      {/* fissaggi delle guide */}
      {fiss.length < 80 &&
        fiss.map((x) => (
          <g key={x}>
            <circle cx={x0 + x * s} cy={yBot - guida / 2} r={1.6} fill="#1c2530" />
            <circle cx={x0 + x * s} cy={yTop + guida / 2} r={1.6} fill="#1c2530" />
          </g>
        ))}
      {/* quote */}
      <QuotaO x1={x0} x2={x0 + w} y={yTop - 22} testo={`larghezza ${f(d.larghezzaMm / 10)} cm`} />
      {pos.length > 1 && <QuotaO x1={x0} x2={x0 + Math.min(d.passoMm, d.larghezzaMm) * s} y={yTop - 6} testo={`passo ${f(d.passoMm / 10)}`} />}
      {pos.length > 2 && Math.abs(ultimoIntervallo - d.passoMm) > 1 && (
        <QuotaO x1={x0 + pos[pos.length - 2] * s} x2={x0 + w} y={yBot + 22} testo={`ultimo ${f(ultimoIntervallo / 10)}`} sopra={false} />
      )}
      {fiss.length > 1 && <QuotaO x1={x0} x2={x0 + Math.min(d.interasseFissaggiMm, d.larghezzaMm) * s} y={yBot + 40} testo={`fissaggi guide ogni ${f(d.interasseFissaggiMm / 10)} cm (max)`} sopra={false} />}
      <QuotaV x={x0 + w + 14} y1={yTop} y2={yBot} testo={`${f(d.altezzaMm / 10)} cm`} />
      <QuotaV x={x0 + w + 62} y1={yTop + guida} y2={yBot - guida} testo={`montante ${f(Math.max(0, d.altezzaMm - d.riduzioneMontanteMm) / 10)}`} lato="dx" />
    </Riquadro>
  );
}

/** Sezione orizzontale (vista dall'alto): lastre, montanti, lana, spessori. */
export function SezioneParete(d: DatiDisegnoParete) {
  const id = useId();
  const intervalli = 3;
  const mx = 80, mt = 50, mr = 210, mb = 40;
  const sx = (W - mx - mr) / (d.passoMm * (intervalli + 0.4));
  const x0 = mx + 0.2 * d.passoMm * sx;
  const lastreLato = d.stratiPerLato * d.spessoreLastraMm;
  const lati = d.lati ?? (d.controparete ? 1 : 2);
  const tot = d.animaMm + lastreLato * lati;
  const sy = Math.min(190 / tot, 4);
  const xl = mx;
  const xr = x0 + intervalli * d.passoMm * sx + 0.2 * d.passoMm * sx;
  const larg = xr - xl;
  const H = mt + tot * sy + mb + 25;
  const yA = mt; // faccia lato A (in alto)
  const yCavita = yA + lastreLato * sy;
  const yB = yCavita + d.animaMm * sy;
  const lana = Math.min(d.lanaMm, d.animaMm);
  const yLana = yCavita + ((d.animaMm - lana) / 2) * sy;
  const ala = Math.min(50, d.passoMm / 3) * sx; // ala del montante (50 mm)

  return (
    <Riquadro titolo="Sezione (vista dall'alto)" nota="(spessori ingranditi rispetto alla larghezza, non in scala)" altezza={H}>
      <defs>
        <Tratteggio id={`${id}-l`} colore="#a16207" />
        <Tratteggio id={`${id}-m`} colore="#6b7785" />
      </defs>
      {/* lastre lato A */}
      {Array.from({ length: d.stratiPerLato }, (_, i) => (
        <rect key={`a${i}`} x={xl} y={yA + i * d.spessoreLastraMm * sy} width={larg} height={d.spessoreLastraMm * sy} fill={i % 2 ? "#e2e7ec" : "#cfd6dd"} stroke="#1c2530" strokeWidth={0.8} />
      ))}
      {/* lana */}
      {lana > 0 && <rect x={xl} y={yLana} width={larg} height={lana * sy} fill={`url(#${id}-l)`} stroke="#a16207" strokeWidth={0.6} opacity={0.8} />}
      {/* lastre lato B oppure muro esistente */}
      {lati === 1 ? (
        <rect x={xl} y={yB} width={larg} height={22} fill={`url(#${id}-m)`} stroke="#1c2530" strokeWidth={0.8} />
      ) : (
        Array.from({ length: d.stratiPerLato }, (_, i) => (
          <rect key={`b${i}`} x={xl} y={yB + i * d.spessoreLastraMm * sy} width={larg} height={d.spessoreLastraMm * sy} fill={i % 2 ? "#cfd6dd" : "#e2e7ec"} stroke="#1c2530" strokeWidth={0.8} />
        ))
      )}
      {/* montanti: C visti dall'alto */}
      {Array.from({ length: intervalli + 1 }, (_, i) => {
        const x = x0 + i * d.passoMm * sx;
        // montante 49x27: la schiena (lato largo) sta contro la lastra da avvitare, i bordi vanno verso il muro
        if (d.montanteSchiena) {
          const w = Math.min(d.montanteSchiena.larghezzaMm, d.passoMm * 0.8) * sx;
          const prof = d.montanteSchiena.profonditaMm * sy;
          return (
            <path
              key={i}
              d={`M ${x - w / 2} ${yCavita + prof} L ${x - w / 2} ${yCavita} L ${x + w / 2} ${yCavita} L ${x + w / 2} ${yCavita + prof}`}
              fill="none"
              stroke="#2563eb"
              strokeWidth={2.2}
            />
          );
        }
        const c = (dx: number, dir: 1 | -1) => (
          <path
            d={`M ${x + dx + dir * ala} ${yCavita} L ${x + dx} ${yCavita} L ${x + dx} ${yCavita + d.animaMm * sy} L ${x + dx + dir * ala} ${yCavita + d.animaMm * sy}`}
            fill="none"
            stroke="#2563eb"
            strokeWidth={2.2}
          />
        );
        return d.dorsoDorso ? (
          <g key={i}>
            {c(-2, -1)}
            {c(2, 1)}
          </g>
        ) : (
          <g key={i}>{c(0, 1)}</g>
        );
      })}
      {/* quote orizzontali */}
      <QuotaO x1={x0} x2={x0 + d.passoMm * sx} y={yA - 10} testo={`interasse montanti ${f(d.passoMm / 10)} cm`} />
      {/* quote verticali */}
      <QuotaV x={xr + 14} y1={yA} y2={yCavita} testo={`lastre ${d.stratiPerLato}×${f(d.spessoreLastraMm)} = ${f(lastreLato)} mm`} />
      <QuotaV x={xr + 14} y1={yCavita} y2={yB} testo={`profilo ${f(d.animaMm)} mm`} />
      {lana > 0 && <QuotaV x={xr + 120} y1={yLana} y2={yLana + lana * sy} testo={`lana ${f(lana)} mm`} />}
      {lati === 2 && <QuotaV x={xr + 14} y1={yB} y2={yB + lastreLato * sy} testo={`lastre ${d.stratiPerLato}×${f(d.spessoreLastraMm)} = ${f(lastreLato)} mm`} />}
      {lati === 1 && (
        <text x={xl + 6} y={yB + 15} fontSize={10} fill="#1c2530">
          muro esistente
        </text>
      )}
      <QuotaV x={xl - 8} y1={yA} y2={lati === 1 ? yB : yB + lastreLato * sy} testo={`${f(tot)} mm`} lato="sx" />
    </Riquadro>
  );
}

/* ------------------------------------------------------------------ */
/* Controsoffitto                                                      */
/* ------------------------------------------------------------------ */

export type DatiDisegnoControsoffitto = {
  doppia: boolean;
  larghezzaMm: number;
  lunghezzaMm: number;
  secondariMm: number;
  primariMm: number | null;
  pendiniMm: number;
  plenumMm: number; // distanza solaio – estradosso lastre
  stratiLastre: number;
  spessoreLastraMm: number;
};

const ALTEZZA_PROFILO_MM = 27;

/** Vista dall'alto (pianta): profili secondari, primari e pendini. */
export function PiantaControsoffitto(d: DatiDisegnoControsoffitto) {
  const mx = 30, mt = 45, mr = 150, mb = 50;
  const s = Math.min((W - mx - mr) / d.lunghezzaMm, 280 / d.larghezzaMm);
  const wL = d.lunghezzaMm * s; // lunghezza (asse x): i secondari corrono lungo questo asse
  const wW = d.larghezzaMm * s;
  const H = mt + wW + mb;
  const x0 = mx, y0 = mt;

  const lin = (tot: number, passo: number) => {
    const v: number[] = [];
    for (let x = passo; x < tot - 1; x += passo) v.push(x);
    return v;
  };
  const sec = lin(d.larghezzaMm, d.secondariMm); // posizioni (asse y) dei secondari
  const pri = d.doppia && d.primariMm ? lin(d.lunghezzaMm, d.primariMm) : []; // posizioni (asse x) dei primari
  // pendini: sui primari (doppia) o sui secondari (singola)
  const pend: { x: number; y: number }[] = [];
  if (d.doppia && pri.length) {
    for (const px of pri) for (let y = d.pendiniMm / 2; y < d.larghezzaMm; y += d.pendiniMm) pend.push({ x: px, y });
  } else {
    for (const sy of sec) for (let x = d.pendiniMm / 2; x < d.lunghezzaMm; x += d.pendiniMm) pend.push({ x, y: sy });
  }

  return (
    <Riquadro titolo="Vista dall'alto (pianta)" nota={d.doppia ? "(secondari azzurri, primari blu, pendini punti)" : "(profili azzurri, pendini punti)"} altezza={H}>
      <rect x={x0} y={y0} width={wL} height={wW} fill="#fff" stroke="#1c2530" strokeWidth={1.2} />
      {sec.map((y) => (
        <line key={`s${y}`} x1={x0} x2={x0 + wL} y1={y0 + y * s} y2={y0 + y * s} stroke="#60a5fa" strokeWidth={1.6} />
      ))}
      {pri.map((x) => (
        <line key={`p${x}`} y1={y0} y2={y0 + wW} x1={x0 + x * s} x2={x0 + x * s} stroke="#1d4fd8" strokeWidth={2.4} />
      ))}
      {pend.length < 400 && pend.map((p, i) => <circle key={i} cx={x0 + p.x * s} cy={y0 + p.y * s} r={2.2} fill="#1c2530" />)}
      <QuotaO x1={x0} x2={x0 + wL} y={y0 - 24} testo={`lunghezza ${f(d.lunghezzaMm / 10)} cm`} />
      {sec.length > 0 && <QuotaV x={x0 + wL + 14} y1={y0} y2={y0 + sec[0] * s} testo={`secondari ogni ${f(d.secondariMm / 10)} cm`} />}
      {pri.length > 0 && <QuotaO x1={x0} x2={x0 + pri[0] * s} y={y0 - 8} testo={`primari ogni ${f(d.primariMm! / 10)} cm`} />}
      <QuotaV x={x0 + wL + 14} y1={y0 + (sec[0] ?? 0) * s} y2={y0 + wW} testo={`larghezza ${f(d.larghezzaMm / 10)} cm`} />
      {pend.length > 1 && d.doppia && pri.length > 0 && (
        <QuotaV x={x0 + pri[0] * s + 10} y1={y0 + (d.pendiniMm / 2) * s} y2={y0 + (d.pendiniMm / 2 + d.pendiniMm) * s} testo={`pendini ogni ${f(d.pendiniMm / 10)} cm`} />
      )}
      {pend.length > 1 && !d.doppia && (
        <QuotaO
          x1={x0 + (d.pendiniMm / 2) * s}
          x2={x0 + (d.pendiniMm / 2 + d.pendiniMm) * s}
          y={y0 + wW + 24}
          testo={`pendini ogni ${f(d.pendiniMm / 10)} cm (lungo i profili)`}
          sopra={false}
        />
      )}
    </Riquadro>
  );
}

/** Sezione verticale: solaio, pendini, profili, lastre, altezza del plenum. */
export function SezioneControsoffitto(d: DatiDisegnoControsoffitto) {
  const id = useId();
  const mx = 120, mt = 30, mr = 180, mb = 30;
  const tratti = 4;
  const sx = (W - mx - mr) / (d.secondariMm * (tratti + 0.4));
  const x0 = mx + 0.2 * d.secondariMm * sx;
  const xl = mx, xr = W - mr;
  const lastre = d.stratiLastre * d.spessoreLastraMm;
  const totV = d.plenumMm + lastre;
  const sy = Math.min(190 / totV, 1.2);
  const ySol = mt;
  const ySolaioBasso = ySol + 14;
  const yEstr = ySolaioBasso + d.plenumMm * sy; // estradosso lastre
  const yIntr = yEstr + lastre * sy;
  const H = yIntr + mb + 20;
  const hp = Math.max(5, ALTEZZA_PROFILO_MM * sy);
  const yPro = yEstr - hp;
  const ysecondari = Array.from({ length: tratti + 1 }, (_, i) => x0 + i * d.secondariMm * sx);

  return (
    <Riquadro
      titolo="Sezione (vista laterale)"
      nota={d.doppia ? "(taglio perpendicolare ai profili secondari)" : "(taglio perpendicolare ai profili)"}
      altezza={H}
    >
      <defs>
        <Tratteggio id={`${id}-s`} colore="#6b7785" />
      </defs>
      <rect x={xl} y={ySol} width={xr - xl} height={14} fill={`url(#${id}-s)`} stroke="#1c2530" strokeWidth={0.8} />
      <text x={xl + 4} y={ySol - 4} fontSize={10} fill="#1c2530">solaio</text>
      {/* lastre */}
      {Array.from({ length: d.stratiLastre }, (_, i) => (
        <rect key={i} x={xl} y={yEstr + i * d.spessoreLastraMm * sy} width={xr - xl} height={Math.max(3, d.spessoreLastraMm * sy)} fill={i % 2 ? "#e2e7ec" : "#cfd6dd"} stroke="#1c2530" strokeWidth={0.8} />
      ))}
      {/* orditura portante (doppia) con pendini; altrimenti pendini diretti */}
      {d.doppia && <rect x={xl} y={yPro - hp - 4} width={xr - xl} height={hp} fill="#1d4fd8" opacity={0.85} />}
      {ysecondari.map((x, i) => (
        <g key={i}>
          {!d.doppia && <line x1={x} y1={ySolaioBasso} x2={x} y2={yPro} stroke="#1c2530" strokeWidth={1.2} />}
          <rect x={x - 5} y={yPro} width={10} height={hp} fill="#60a5fa" stroke="#1d4fd8" strokeWidth={0.8} />
        </g>
      ))}
      {d.doppia &&
        [0, 1, 2].map((i) => xl + 30 + i * d.pendiniMm * sx).filter((x) => x < xr).map((x) => (
          <line key={x} x1={x} y1={ySolaioBasso} x2={x} y2={yPro - hp - 4} stroke="#1c2530" strokeWidth={1.2} />
        ))}
      {/* quote */}
      <QuotaO x1={ysecondari[0]} x2={ysecondari[1]} y={yIntr + 18} testo={`interasse profili ${f(d.secondariMm / 10)} cm`} sopra={false} />
      {d.doppia && (
        <QuotaO x1={xl + 30} x2={xl + 30 + d.pendiniMm * sx} y={ySolaioBasso + 14} testo={`pendini ${f(d.pendiniMm / 10)} cm`} sopra={false} />
      )}
      <QuotaV x={xr + 14} y1={ySolaioBasso} y2={yEstr} testo={`plenum ${f(d.plenumMm / 10)} cm`} />
      <QuotaV x={xr + 14} y1={yEstr} y2={yIntr} testo={`lastre ${d.stratiLastre}×${f(d.spessoreLastraMm)} = ${f(lastre)} mm`} />
      <QuotaV x={xl - 10} y1={ySolaioBasso} y2={yIntr} testo={`totale ${f((d.plenumMm + lastre) / 10)} cm`} lato="sx" />
    </Riquadro>
  );
}
