"use client";

import { useState, type ReactNode } from "react";
import type { Apertura, TipoApertura } from "@/lib/mappatura/geometria";
import { NOME_APERTURA } from "@/lib/mappatura/geometria";
import { FORME, MISURE_PREDEFINITE, type Forma } from "@/lib/mappatura/editor";

// Finestre di dialogo dell'editor pianta (si aprono sopra il canvas; la tastiera non le copre perché stanno in alto).

function Scheda({ titolo, icona, onChiudi, children, azioni }: { titolo: string; icona?: string; onChiudi: () => void; children: ReactNode; azioni?: ReactNode }) {
  return (
    <div className="ed-modale" onPointerDown={(e) => e.target === e.currentTarget && onChiudi()}>
      <div className="ed-scheda" role="dialog" aria-label={titolo}>
        <div className="ed-scheda-titolo">
          {icona && <span className="ed-scheda-ico">{icona}</span>}
          <strong>{titolo}</strong>
        </div>
        {children}
        {azioni && <div className="ed-scheda-azioni">{azioni}</div>}
      </div>
    </div>
  );
}

const Scelta = <T extends string>({ valore, opzioni, onCambia }: { valore: T; opzioni: [T, string][]; onCambia: (v: T) => void }) => (
  <div className="ed-scelta">
    {opzioni.map(([v, nome]) => (
      <button key={v} type="button" className={valore === v ? "on" : ""} onClick={() => onCambia(v)}>
        {nome}
      </button>
    ))}
  </div>
);

function Numero({ etichetta, valore, onCambia, suffisso }: { etichetta: string; valore: string; onCambia: (v: string) => void; suffisso: string }) {
  return (
    <label className="ed-num">
      <span>{etichetta}</span>
      <div>
        <input inputMode="decimal" value={valore} onChange={(e) => onCambia(e.target.value)} onFocus={(e) => e.target.select()} />
        <em>{suffisso}</em>
      </div>
    </label>
  );
}

export type EsitoLinea = { lunghezza: string; spessore: string; mostra: boolean; lato: "fuori" | "dentro"; allineamento: "centro" | "interno" | "esterno" };

// "Modifica linea": lunghezza, spessore, mostra quota, da che parte
export function ModaleLinea({
  iniziale,
  unita,
  onApplica,
  onChiudi,
}: {
  iniziale: EsitoLinea;
  unita: string;
  onApplica: (e: EsitoLinea) => void;
  onChiudi: () => void;
}) {
  const [v, setV] = useState(iniziale);
  return (
    <Scheda
      titolo="Modifica muro"
      icona="📏"
      onChiudi={onChiudi}
      azioni={
        <>
          <button type="button" className="ed-b" onClick={onChiudi}>
            Annulla
          </button>
          <button type="button" className="ed-b ed-ok" onClick={() => onApplica(v)}>
            Applica
          </button>
        </>
      }
    >
      <Numero etichetta="Lunghezza" valore={v.lunghezza} suffisso={unita} onCambia={(lunghezza) => setV({ ...v, lunghezza })} />
      <Numero etichetta="Spessore" valore={v.spessore} suffisso="cm" onCambia={(spessore) => setV({ ...v, spessore })} />
      <div className="ed-riga-scelta">
        <span>Lo spessore sta</span>
        <Scelta valore={v.allineamento} opzioni={[["centro", "Centrato"], ["interno", "Dentro"], ["esterno", "Fuori"]]} onCambia={(allineamento) => setV({ ...v, allineamento })} />
      </div>
      <label className="ed-spunta">
        <input type="checkbox" checked={v.mostra} onChange={(e) => setV({ ...v, mostra: e.target.checked })} />
        Mostra la quota di questo muro
      </label>
      <div className="ed-riga-scelta">
        <span>Posizione della quota</span>
        <Scelta valore={v.lato} opzioni={[["fuori", "Fuori"], ["dentro", "Dentro"]]} onCambia={(lato) => setV({ ...v, lato })} />
      </div>
    </Scheda>
  );
}

export type EsitoApertura = {
  tipo: TipoApertura;
  a: string;
  larghezza: string;
  b: string;
  altezza: string;
  davanzale: string;
  ultimo: "a" | "b";
  cerniera: "sinistra" | "destra";
  verso: "interno" | "esterno";
};

// Porta / finestra / foro: distanze dai due angoli del muro, larghezza e altezza
export function ModaleApertura({
  iniziale,
  angoloA,
  angoloB,
  unita,
  intervalli = [],
  lunghezzaMuro = 0,
  onApplica,
  onChiudi,
  onElimina,
}: {
  iniziale: EsitoApertura;
  angoloA: number;
  angoloB: number;
  unita: string;
  // tratti del muro tra due punti consecutivi (angoli o punti di riferimento), in metri
  intervalli?: { da: number; a: number; nomeDa: string; nomeA: string }[];
  lunghezzaMuro?: number;
  onApplica: (e: EsitoApertura) => void;
  onChiudi: () => void;
  onElimina: () => void;
}) {
  const [v, setV] = useState(iniziale);
  const [tratto, setTratto] = useState(-1);
  const k = unita === "cm" ? 100 : 1;
  const num = (t: string) => parseFloat(t.replace(",", ".")) || 0;
  const fmt = (m: number) => String(Math.round(m * k * 100) / 100).replace(".", ",");
  // dal valore di "a" e dalla larghezza capisco in quale tratto cade l'apertura
  const centro = (num(v.a) + num(v.larghezza) / 2) / k;
  const trattoAttuale = tratto >= 0 ? tratto : intervalli.findIndex((t) => centro >= t.da - 1e-6 && centro <= t.a + 1e-6);
  const iv = trattoAttuale >= 0 ? intervalli[trattoAttuale] : undefined;
  const scelgoTratto = (i: number) => {
    const t = intervalli[i];
    const w = num(v.larghezza) / k;
    const pos = t.da + Math.max((t.a - t.da - w) / 2, 0);
    setTratto(i);
    setV({ ...v, a: fmt(pos), b: fmt(Math.max(lunghezzaMuro - pos - w, 0)), ultimo: "a" });
  };
  return (
    <Scheda
      titolo={`Modifica ${NOME_APERTURA[v.tipo].toLowerCase()}`}
      icona="🚪"
      onChiudi={onChiudi}
      azioni={
        <>
          <button type="button" className="ed-b ed-peric" onClick={onElimina}>
            🗑
          </button>
          <button type="button" className="ed-b" onClick={onChiudi}>
            Annulla
          </button>
          <button type="button" className="ed-b ed-ok" onClick={() => onApplica(v)}>
            Applica
          </button>
        </>
      }
    >
      <Scelta
        valore={v.tipo}
        opzioni={[["porta", "Porta"], ["finestra", "Finestra"], ["passaggio", "Foro"], ["riferimento", "Punto"]]}
        onCambia={(tipo) => {
          // misure predefinite del nuovo tipo, ma solo dove erano ancora quelle predefinite (o vuote)
          const vecchia = MISURE_PREDEFINITE[v.tipo];
          const nuova = MISURE_PREDEFINITE[tipo];
          const uguale = (t: string, m?: number) => !t.trim() || (m !== undefined && Math.abs(num(t) / k - m) < 0.005);
          setV({
            ...v,
            tipo,
            larghezza: nuova.larghezza > 0 && uguale(v.larghezza, vecchia.larghezza) ? fmt(nuova.larghezza) : v.larghezza,
            altezza: uguale(v.altezza, vecchia.altezza) ? (nuova.altezza ? fmt(nuova.altezza) : "") : v.altezza,
            davanzale: uguale(v.davanzale, vecchia.davanzale) ? (nuova.davanzale ? fmt(nuova.davanzale) : "") : v.davanzale,
          });
        }}
      />
      {v.tipo === "porta" && (
        <>
          <div className="ed-riga-scelta">
            <span>Cerniera a</span>
            <Scelta valore={v.cerniera} opzioni={[["sinistra", "Sinistra"], ["destra", "Destra"]]} onCambia={(cerniera) => setV({ ...v, cerniera })} />
          </div>
          <div className="ed-riga-scelta">
            <span>Si apre verso</span>
            <Scelta valore={v.verso} opzioni={[["interno", "Dentro la stanza"], ["esterno", "Fuori"]]} onCambia={(verso) => setV({ ...v, verso })} />
          </div>
          <p className="ed-nota">Sinistra e destra si vedono stando dentro la stanza, di fronte al muro.</p>
        </>
      )}
      {intervalli.length > 1 && v.tipo !== "riferimento" && (
        <div className="ed-riga-scelta">
          <span>Tra quali punti</span>
          <div className="ed-scelta">
            {intervalli.map((t, i) => (
              <button key={i} type="button" className={i === trattoAttuale ? "on" : ""} onClick={() => scelgoTratto(i)}>
                {t.nomeDa}–{t.nomeA}
              </button>
            ))}
          </div>
        </div>
      )}
      {v.tipo !== "riferimento" && iv && (
        <p className="ed-nota">
          Dal punto {iv.nomeDa}: {fmt(num(v.a) / k - iv.da)} {unita}. Dal punto {iv.nomeA}: {fmt(iv.a - num(v.a) / k - num(v.larghezza) / k)} {unita}.
        </p>
      )}
      <Numero etichetta={`Dall'angolo ${angoloA}`} valore={v.a} suffisso={unita} onCambia={(a) => setV({ ...v, a, ultimo: "a" })} />
      {v.tipo !== "riferimento" && <Numero etichetta="Larghezza" valore={v.larghezza} suffisso={unita} onCambia={(larghezza) => setV({ ...v, larghezza })} />}
      <Numero etichetta={`Dall'angolo ${angoloB}`} valore={v.b} suffisso={unita} onCambia={(b) => setV({ ...v, b, ultimo: "b" })} />
      {v.tipo === "riferimento" && <p className="ed-nota">Punto sul muro che non lo spezza: serve da riferimento (per esempio per porte e finestre, o dove il tetto è più alto).</p>}
      <Numero etichetta={v.tipo === "riferimento" ? "Altezza in questo punto (facoltativa)" : "Altezza (facoltativa)"} valore={v.altezza} suffisso={unita} onCambia={(altezza) => setV({ ...v, altezza })} />
      {v.tipo === "finestra" && <Numero etichetta="Davanzale (altezza da terra)" valore={v.davanzale} suffisso={unita} onCambia={(davanzale) => setV({ ...v, davanzale })} />}
    </Scheda>
  );
}

// Stanza: nome, rotazione e altezza delle pareti (una per tutta la stanza o una per angolo)
export function ModaleStanza({
  nome,
  onNome,
  onRuota,
  altezza,
  altezzeAngoli,
  nAngoli,
  unita,
  onAltezza,
  onChiudi,
}: {
  nome: string;
  onNome: (n: string) => void;
  onRuota: (gradi: number) => void;
  altezza: number | undefined; // m, per tutta la stanza
  altezzeAngoli: number[] | undefined; // m, uno per angolo (soffitto inclinato)
  nAngoli: number;
  unita: string;
  onAltezza: (tutta: number | undefined, angoli: number[] | undefined) => void;
  onChiudi: () => void;
}) {
  const k = unita === "cm" ? 100 : 1;
  const fmt = (m: number | undefined) => (m ? String(Math.round(m * k * 100) / 100).replace(".", ",") : "");
  const leggi = (t: string) => {
    const x = parseFloat(t.replace(",", ".")) / k;
    return x > 0 ? x : undefined;
  };
  const perAngolo = !!altezzeAngoli;
  return (
    <Scheda
      titolo="Modifica stanza"
      icona="🏠"
      onChiudi={onChiudi}
      azioni={
        <button type="button" className="ed-b ed-ok" onClick={onChiudi}>
          Fatto
        </button>
      }
    >
      <label className="ed-num">
        <span>Nome</span>
        <div>
          <input value={nome} onChange={(e) => onNome(e.target.value)} placeholder="Es. Soggiorno" />
        </div>
      </label>
      <div className="ed-riga-scelta">
        <span>Ruota</span>
        <div className="ed-scelta">
          <button type="button" onClick={() => onRuota(-90)}>↺ 90°</button>
          <button type="button" onClick={() => onRuota(90)}>↻ 90°</button>
          <button type="button" onClick={() => onRuota(-1)}>−1°</button>
          <button type="button" onClick={() => onRuota(1)}>+1°</button>
        </div>
      </div>
      <div className="ed-riga-scelta">
        <span>Altezza pareti</span>
        <div className="ed-scelta">
          <button type="button" className={!perAngolo ? "on" : ""} onClick={() => onAltezza(altezza ?? (altezzeAngoli ? Math.max(...altezzeAngoli) : undefined), undefined)}>
            Uguale
          </button>
          <button
            type="button"
            className={perAngolo ? "on" : ""}
            onClick={() => onAltezza(altezza, altezzeAngoli ?? Array.from({ length: nAngoli }, () => altezza ?? 2.7))}
          >
            Per angolo
          </button>
        </div>
      </div>
      {!perAngolo ? (
        <Numero etichetta="Altezza" valore={fmt(altezza)} suffisso={unita} onCambia={(t) => onAltezza(leggi(t), undefined)} />
      ) : (
        <>
          {altezzeAngoli!.map((h, i) => (
            <Numero
              key={i}
              etichetta={`Altezza all'angolo ${i + 1}`}
              valore={fmt(h)}
              suffisso={unita}
              onCambia={(t) => onAltezza(altezza, altezzeAngoli!.map((x, j) => (j === i ? (leggi(t) ?? 0.01) : x)))}
            />
          ))}
          <p className="ed-nota">Per un soffitto inclinato: ogni angolo ha la sua altezza, tra due angoli la parete sale o scende in linea retta.</p>
        </>
      )}
    </Scheda>
  );
}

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

// Scelta della forma della stanza da aggiungere: la prima voce è il rilievo con la fotocamera (AR)
export function ModaleForme({ accanto, daPunto, onForma, onRilievo, onLinea, onTraccia, onChiudi }: { accanto: boolean; daPunto?: boolean; onForma: (f: Forma) => void; onRilievo: () => void; onLinea?: () => void; onTraccia?: () => void; onChiudi: () => void }) {
  return (
    <Scheda
      titolo={accanto ? "Stanza accanto al muro" : daPunto ? "Stanza dal punto" : "Aggiungi una stanza"}
      icona="⬚"
      onChiudi={onChiudi}
      azioni={
        <button type="button" className="ed-b" onClick={onChiudi}>
          Chiudi
        </button>
      }
    >
      <div className="ed-forme">
        <button type="button" className="ed-cella ed-ar" onClick={onRilievo}>
          <span className="ed-emoji">📷</span>
          <span>Rilievo AR</span>
        </button>
        {onTraccia && (
          <button type="button" className="ed-cella ed-ar" onClick={onTraccia}>
            <span className="ed-emoji">✏️</span>
            <span>Traccia con le quote</span>
          </button>
        )}
        {onLinea && (
          <button type="button" className="ed-cella" onClick={onLinea}>
            <span className="ed-emoji">▬</span>
            <span>Muretto (linea singola)</span>
          </button>
        )}
        {FORME.map((f) => (
          <button key={f.id} type="button" className="ed-cella" onClick={() => onForma(f)}>
            <Anteprima forma={f} />
            <span>{f.nome}</span>
          </button>
        ))}
      </div>
      <p className="ed-nota">{accanto ? "La nuova stanza nasce attaccata al muro scelto: il muro diventa uno solo." : daPunto ? "Il primo angolo della stanza parte dal punto scelto." : "La stanza compare al centro della vista."}</p>
    </Scheda>
  );
}

export type { Apertura };

// Muretto (linea singola): lunghezza e spessore
export function ModaleMuretto({
  lunghezza,
  spessore,
  unita,
  onApplica,
  onChiudi,
  onElimina,
}: {
  lunghezza: string;
  spessore: string;
  unita: string;
  onApplica: (lunghezza: string, spessore: string) => void;
  onChiudi: () => void;
  onElimina: () => void;
}) {
  const [l, setL] = useState(lunghezza);
  const [sp, setSp] = useState(spessore);
  return (
    <Scheda
      titolo="Modifica muretto"
      icona="▬"
      onChiudi={onChiudi}
      azioni={
        <>
          <button type="button" className="ed-b ed-peric" onClick={onElimina}>
            🗑
          </button>
          <button type="button" className="ed-b" onClick={onChiudi}>
            Annulla
          </button>
          <button type="button" className="ed-b ed-ok" onClick={() => onApplica(l, sp)}>
            Applica
          </button>
        </>
      }
    >
      <Numero etichetta="Lunghezza" valore={l} suffisso={unita} onCambia={setL} />
      <Numero etichetta="Spessore" valore={sp} suffisso="cm" onCambia={setSp} />
      <p className="ed-nota">Trascina le due estremità per spostarle; con Shift restano in linea retta.</p>
    </Scheda>
  );
}
