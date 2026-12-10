"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { isNativeArAvailable, measurePoints, type Chiusura } from "@/lib/native-ar";
import { distanza, fmtMetri, NOME_APERTURA, type Apertura, type Punto, type TipoApertura } from "@/lib/mappatura/geometria";
import { applicaAperture, type Marcatura } from "@/lib/mappatura/aperture-ar";

// Misura con la realtà aumentata (WebXR, sessione "immersive-ar").
// Il mirino è un puntino fisso al centro dello schermo: l'hit-test lancia un
// "raggio" dal centro della fotocamera e trova il punto reale (pavimento,
// parete...). Un tocco sullo schermo conferma il punto.
// Nella piantina contano solo x e z (la vista dall'alto), l'altezza si ignora.

// Traduce l'errore tecnico in una frase comprensibile
function spiegaErrore(e: unknown): string {
  const nome = e instanceof DOMException || e instanceof Error ? e.name : "";
  const msg = e instanceof Error ? e.message : String(e);
  if (msg === "DOM_OVERLAY")
    return "Il tuo Chrome non permette di mostrare mirino e pulsanti sopra la fotocamera. Aggiorna Chrome dal Play Store e riprova.";
  if (nome === "NotAllowedError" || nome === "SecurityError")
    return "Permesso negato: consenti l'uso della fotocamera per questo sito (icona del lucchetto accanto all'indirizzo > Permessi) e riprova.";
  if (nome === "NotSupportedError")
    return "Questo telefono o questa versione di Chrome non supporta le funzioni AR richieste (hit-test). Aggiorna Chrome e \"Google Play Services per AR\".";
  if (nome === "InvalidStateError")
    return "Un'altra sessione fotocamera è già aperta: chiudi le altre app che usano la fotocamera e riprova.";
  return `Non riesco ad avviare la realtà aumentata (${nome || "errore"}: ${msg}).`;
}

export default function MisuraAR({
  onFine,
}: {
  onFine: (punti: Punto[], dubbi?: number[], aperture?: Apertura[]) => void;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const controlliRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sessioneRef = useRef<XRSession | null>(null);
  const puntiRef = useRef<Punto[]>([]);
  const ultimoHitRef = useRef<Punto | null>(null);
  const ultimaAltezzaRef = useRef<number | null>(null); // altezza (y) dell'ultimo punto trovato
  const primaAltezzaRef = useRef<number | null>(null); // altezza del primo punto fissato
  // Aggancio automatico alle superfici rilevate: spento = il punto dipende solo da dove punta e tocca l'utente
  const [aggancio, setAggancio] = useState(false);
  const agganciaRef = useRef(false);
  const [errore, setErrore] = useState<string | null>(null);
  // Dopo il rilievo nativo: passo facoltativo per segnare porte, finestre e fori tra i punti presi
  const [bozza, setBozza] = useState<{ punti: Punto[]; dubbi: number[]; chiusura?: Chiusura; riferimenti?: number[]; anteprimaL?: { prima: Punto[]; dopo: Punto[] } } | null>(null);
  const [attivo, setAttivo] = useState(false);
  const [hud, setHud] = useState<{ punti: Punto[]; live: number | null; mirino: boolean }>({
    punti: [],
    live: null,
    mirino: false,
  });

  // I pulsanti sopra la fotocamera non devono "confermare" il punto
  useEffect(() => {
    const el = controlliRef.current;
    if (!el) return;
    const ferma = (e: Event) => e.preventDefault();
    el.addEventListener("beforexrselect", ferma);
    return () => el.removeEventListener("beforexrselect", ferma);
  }, []);

  // Se si lascia la pagina a sessione aperta, la chiudiamo
  useEffect(() => () => void sessioneRef.current?.end().catch(() => {}), []);

  async function avvia() {
    setErrore(null);
    agganciaRef.current = aggancio;
    // Nell'app Android: schermata AR nativa (ARCore). Nel browser: WebXR come prima.
    if (await isNativeArAvailable()) {
      try {
        const pts = await measurePoints(3, 50, aggancio);
        if (pts) setBozza(pts);
      } catch (e) {
        setErrore(`Misura nativa non riuscita: ${e instanceof Error ? e.message : String(e)}`);
      }
      return;
    }
    const xr = navigator.xr;
    const overlay = overlayRef.current;
    const canvas = canvasRef.current;
    if (!xr || !overlay || !canvas) return;
    puntiRef.current = [];
    ultimoHitRef.current = null;
    ultimaAltezzaRef.current = null;
    primaAltezzaRef.current = null;
    setHud({ punti: [], live: null, mirino: false });

    try {
      overlay.style.display = "";
      const session = await xr.requestSession("immersive-ar", {
        requiredFeatures: ["hit-test"],
        optionalFeatures: ["dom-overlay"],
        domOverlay: { root: overlay },
      });
      sessioneRef.current = session;
      // Senza dom-overlay non si vedrebbero mirino e pulsanti: meglio fermarsi
      if (!session.domOverlayState) {
        await session.end().catch(() => {});
        throw new Error("DOM_OVERLAY");
      }

      const gl = canvas.getContext("webgl", { xrCompatible: true, alpha: true });
      if (!gl) throw new Error("WebGL non disponibile");
      await gl.makeXRCompatible();
      await session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });

      const spazioRif = await session.requestReferenceSpace("local");
      const spazioVista = await session.requestReferenceSpace("viewer");
      const hitSource = await session.requestHitTestSource?.({ space: spazioVista });
      if (!hitSource) throw new Error("Hit-test non disponibile");

      let ultimoAgg = 0;
      const frame = (t: number, f: XRFrame) => {
        session.requestAnimationFrame(frame);
        const layer = session.renderState.baseLayer;
        if (layer) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
          gl.clearColor(0, 0, 0, 0); // trasparente: si vede la fotocamera
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
        const pos = f.getHitTestResults(hitSource)[0]?.getPose(spazioRif)?.transform.position;
        ultimoHitRef.current = pos ? { x: pos.x, y: pos.z } : null;
        ultimaAltezzaRef.current = pos ? pos.y : null;
        // Senza aggancio, dopo il primo punto: il raggio dal centro dello schermo viene intersecato con il
        // piano orizzontale del primo punto. Conta solo dove punta l'utente, non cosa riconosce l'app.
        const h0 = primaAltezzaRef.current;
        if (!agganciaRef.current && h0 !== null) {
          const t = f.getViewerPose(spazioRif)?.transform;
          let libero: Punto | null = null;
          if (t) {
            const { x, y, z, w } = t.orientation;
            const d = { x: -2 * (x * z + w * y), y: -2 * (y * z - w * x), z: -(1 - 2 * (x * x + y * y)) };
            if (Math.abs(d.y) > 0.05) {
              const k = (h0 - t.position.y) / d.y;
              if (k > 0.2 && k < 8) libero = { x: t.position.x + d.x * k, y: t.position.z + d.z * k };
            }
          }
          ultimoHitRef.current = libero;
          ultimaAltezzaRef.current = libero ? h0 : null;
        }

        // Aggiorna l'interfaccia al massimo ~8 volte al secondo
        if (t - ultimoAgg > 120) {
          ultimoAgg = t;
          const pts = puntiRef.current;
          const hit = ultimoHitRef.current;
          setHud({
            punti: [...pts],
            live: hit && pts.length ? distanza(pts[pts.length - 1], hit) : null,
            mirino: !!hit,
          });
        }
      };
      session.requestAnimationFrame(frame);

      // Un tocco sullo schermo = conferma il punto sotto il mirino
      session.addEventListener("select", () => {
        const hit = ultimoHitRef.current;
        if (!hit) return;
        const pts = puntiRef.current;
        // Tocco entro ~2 cm dal primo punto: chiude la stanza (il punto non viene aggiunto).
        // Solo con l'aggancio acceso: altrimenti si chiude con «Fine».
        if (agganciaRef.current && pts.length >= 3 && distanza(hit, pts[0]) <= 0.02) {
          session.end().catch(() => {});
          return;
        }
        if (pts.length === 0) primaAltezzaRef.current = ultimaAltezzaRef.current;
        puntiRef.current = [...pts, hit];
        setHud((h) => ({ ...h, punti: [...puntiRef.current] }));
      });

      session.addEventListener("end", () => {
        hitSource.cancel();
        overlay.style.display = "none";
        sessioneRef.current = null;
        setAttivo(false);
        if (puntiRef.current.length >= 3) onFine([...puntiRef.current]);
      });
      setAttivo(true);
    } catch (e) {
      overlay.style.display = "none";
      setAttivo(false);
      setErrore(spiegaErrore(e));
    }
  }

  function annullaUltimo() {
    puntiRef.current = puntiRef.current.slice(0, -1);
    if (!puntiRef.current.length) primaAltezzaRef.current = null;
    setHud((h) => ({ ...h, punti: [...puntiRef.current] }));
  }

  // Mini-mappa in alto: i punti già presi, visti dall'alto
  const mini = (() => {
    const pts = hud.punti;
    if (!pts.length) return null;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    const w = Math.max(Math.max(...xs) - minX, 0.5);
    const h = Math.max(Math.max(...ys) - minY, 0.5);
    const s = Math.min(100 / w, 100 / h);
    return pts.map((p) => `${10 + (p.x - minX) * s},${10 + (p.y - minY) * s}`).join(" ");
  })();

  const n = hud.punti.length;
  if (bozza?.anteprimaL) {
    const { prima, dopo } = bozza.anteprimaL;
    return (
      <AnteprimaL
        prima={prima}
        dopo={dopo}
        onConferma={() => setBozza({ ...bozza, anteprimaL: undefined })}
        onAnnulla={() => setBozza(null)}
      />
    );
  }
  if (bozza) {
    return (
      <SegnaAperture
        punti={bozza.punti}
        dubbi={bozza.dubbi}
        chiusura={bozza.chiusura}
        riferimentiIniziali={bozza.riferimenti}
        onFine={(p, d, ap) => {
          setBozza(null);
          onFine(p, d, ap);
        }}
      />
    );
  }
  return (
    <>
      <label className="small" style={{ display: "flex", gap: 8, alignItems: "flex-start", margin: "0 0 8px" }}>
        <input type="checkbox" checked={aggancio} onChange={(e) => setAggancio(e.target.checked)} disabled={attivo} />
        <span>
          Aggancio automatico alle superfici rilevate (consigliato spento: il punto è calcolato solo da dove tocchi tu, senza
          badare a cosa l&apos;app riconosce come angolo o bordo; pilastri e rientranze vanno toccati come angoli veri)
        </span>
      </label>
      <button type="button" onClick={avvia} disabled={attivo}>
        Avvia misura con la fotocamera
      </button>
      {errore && <p className="error">{errore}</p>}

      {/* Questo blocco diventa a schermo intero sopra la fotocamera */}
      <div ref={overlayRef} className="ar-overlay" style={{ display: "none" }}>
        <canvas ref={canvasRef} className="ar-canvas" />
        <div className="ar-reticolo" style={{ opacity: hud.mirino ? 1 : 0.35 }} />
        <div ref={controlliRef} className="ar-controlli">
          <div className="ar-info">
            <strong>{n} {n === 1 ? "punto" : "punti"}</strong>
            {hud.live !== null && <span> · al mirino: {fmtMetri(hud.live)}</span>}
            <div className="ar-suggerimento">
              {!hud.mirino
                ? "Muovi lentamente il telefono per far riconoscere il pavimento…"
                : n === 0
                  ? "Punta il puntino su un angolo e tocca lo schermo."
                  : agganciaRef.current
                    ? "Vai all'angolo successivo e tocca. Servono almeno 3 punti. Per chiudere, tocca sul primo punto."
                    : "Vai all'angolo successivo e tocca. Servono almeno 3 punti. Per chiudere, premi Fine."}
            </div>
          </div>
          {mini && (
            <svg viewBox="0 0 120 120" className="ar-mini">
              <polyline points={mini} fill="none" stroke="#fff" strokeWidth={2} />
            </svg>
          )}
          <div className="ar-bottoni">
            <button type="button" className="secondary" onClick={annullaUltimo} disabled={!n}>
              Annulla ultimo
            </button>
            <button type="button" onClick={() => sessioneRef.current?.end()} disabled={n < 3}>
              Fine
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

// ---- Passo dopo il rilievo: segna porte, finestre e fori ----
// Si tocca il tratto tra due punti (inizio e fine dell'apertura) e si dice cos'è. I due punti spariscono:
// resta il muro da angolo ad angolo e l'apertura entra con distanza dall'angolo e larghezza.
function SegnaAperture({
  punti,
  dubbi,
  chiusura,
  riferimentiIniziali,
  onFine,
}: {
  punti: Punto[];
  dubbi: number[];
  chiusura?: Chiusura;
  riferimentiIniziali?: number[];
  onFine: (punti: Punto[], dubbi: number[], aperture?: Apertura[]) => void;
}) {
  const [marc, setMarc] = useState<Marcatura[]>([]);
  const [scelto, setScelto] = useState<number | null>(null);
  const [rif, setRif] = useState<number[]>(riferimentiIniziali ?? []); // punti segnati come riferimento (anche dal rombo dorato in AR)
  const [puntoSc, setPuntoSc] = useState<number | null>(null);
  const n = punti.length;

  const esito = useMemo(() => applicaAperture(punti, dubbi, marc, rif), [punti, dubbi, marc, rif]);

  // disegno dall'alto, adattato a 300x300
  const xs = punti.map((p) => p.x);
  const ys = punti.map((p) => p.y);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const w = Math.max(Math.max(...xs) - minX, 0.5);
  const h = Math.max(Math.max(...ys) - minY, 0.5);
  const sc = Math.min(280 / w, 280 / h);
  const q = (p: Punto) => ({ x: 10 + (p.x - minX) * sc, y: 10 + (p.y - minY) * sc });
  const tipoDi = (t: number) => marc.find((m) => m.tratto === t)?.tipo;
  const colore = (t: TipoApertura | undefined) => (t === "porta" ? "#4ade80" : t === "finestra" ? "#60a5fa" : t === "passaggio" ? "#fbbf24" : "#fff");

  function imposta(tipo: TipoApertura | null) {
    if (scelto === null) return;
    setMarc((m) => {
      const resto = m.filter((x) => x.tratto !== scelto);
      return tipo ? [...resto, { tratto: scelto, tipo }] : resto;
    });
    setScelto(null);
  }

  function segnaRiferimento(si: boolean) {
    if (puntoSc === null) return;
    const i = puntoSc;
    setRif((r) => (si ? [...r.filter((x) => x !== i), i] : r.filter((x) => x !== i)));
    // un punto non può essere insieme inizio/fine di un'apertura e di riferimento
    if (si) setMarc((m) => m.filter((x) => x.tratto !== i && (x.tratto + 1) % n !== i));
    setPuntoSc(null);
  }

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 400, background: "#0f1226", color: "#fff", display: "flex", flexDirection: "column", padding: "1rem", gap: ".75rem", overflowY: "auto" }}>
      <strong style={{ fontSize: "1.1rem" }}>Segna porte, finestre e fori</strong>
      {chiusura && (
        <span className="small" style={{ background: "rgba(255,255,255,.1)", padding: ".5rem .75rem", borderRadius: 8 }}>
          Controllo di chiusura: tornando sul primo punto l&apos;AR è fuori di {fmtMetri(chiusura.errore)} su {fmtMetri(chiusura.perimetro)} di percorso
          ({((100 * chiusura.errore) / chiusura.perimetro).toFixed(1).replace(".", ",")}%). L&apos;errore è stato distribuito sui punti in proporzione al percorso.
        </span>
      )}
      <span className="muted small">
        Tocca il tratto tra il punto dove inizia l&apos;apertura e quello dove finisce, poi scegli cos&apos;è. I due punti vengono tolti: resta il muro da angolo ad angolo con l&apos;apertura e le sue misure. Per un punto di riferimento (per esempio dove il tetto è più alto) tocca il punto: non spezza il muro. Se non ce ne sono, premi Fine.
      </span>
      <svg viewBox="0 0 300 300" style={{ width: "100%", maxWidth: 420, alignSelf: "center", background: "rgba(255,255,255,.05)", borderRadius: 12, touchAction: "manipulation" }}>
        {punti.map((p, i) => {
          const a = q(p), b = q(punti[(i + 1) % n]);
          const t = tipoDi(i);
          return (
            <g key={i} onClick={() => { setScelto(i); setPuntoSc(null); }}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={26} />
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={scelto === i ? "#f472b6" : colore(t)} strokeWidth={t || scelto === i ? 5 : 2.5} strokeLinecap="round" />
            </g>
          );
        })}
        {punti.map((p, i) => {
          const a = q(p);
          const eRif = rif.includes(i);
          return (
            <g key={i} onClick={() => { setPuntoSc(i); setScelto(null); }}>
              <circle cx={a.x} cy={a.y} r={14} fill="transparent" />
              <circle cx={a.x} cy={a.y} r={puntoSc === i ? 7 : 4} fill={eRif ? "#fbbf24" : "#8f7df5"} stroke={puntoSc === i ? "#f472b6" : "#0f1226"} strokeWidth={1.5} />
            </g>
          );
        })}
      </svg>

      {puntoSc !== null ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: ".5rem" }}>
          <span style={{ width: "100%" }}>Punto {puntoSc + 1}: è un angolo o un punto di riferimento sul muro?</span>
          <button type="button" onClick={() => segnaRiferimento(true)}>◆ Punto di riferimento</button>
          <button type="button" className="secondary" onClick={() => segnaRiferimento(false)}>Angolo</button>
        </div>
      ) : scelto !== null ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: ".5rem" }}>
          <span style={{ width: "100%" }}>
            Tratto lungo {fmtMetri(distanza(punti[scelto], punti[(scelto + 1) % n]))}: cos&apos;è?
          </span>
          {(["porta", "finestra", "passaggio"] as TipoApertura[]).map((t) => (
            <button key={t} type="button" onClick={() => imposta(t)}>{NOME_APERTURA[t]}</button>
          ))}
          <button type="button" className="secondary" onClick={() => imposta(null)}>Togli</button>
        </div>
      ) : (
        <span className="muted small">
          {marc.length || rif.length ? `${marc.length} ${marc.length === 1 ? "apertura segnata" : "aperture segnate"}, ${rif.length} ${rif.length === 1 ? "punto di riferimento" : "punti di riferimento"}.` : "Nessuna apertura segnata."}
        </span>
      )}

      {esito.aperture.map((a) => (
        <span key={a.id} className="small">
          {NOME_APERTURA[a.tipo]}: a {fmtMetri(a.posizione)} dall&apos;angolo{a.tipo === "riferimento" ? "" : `, larga ${fmtMetri(a.larghezza)}`}
        </span>
      ))}
      {esito.errore && <p className="error">{esito.errore}</p>}

      <div style={{ display: "flex", gap: ".75rem", marginTop: "auto" }}>
        <button type="button" className="secondary" style={{ flex: 1 }} onClick={() => onFine(punti, dubbi)}>
          Salta
        </button>
        <button type="button" style={{ flex: 1 }} disabled={!!esito.errore} onClick={() => onFine(esito.punti, esito.dubbi, esito.aperture)}>
          Fine
        </button>
      </div>
    </div>
  );
}

// ---- Anteprima della chiusura a L: la stanza rettangolare ricavata da 3 angoli ----
function AnteprimaL({ prima, dopo, onConferma, onAnnulla }: { prima: Punto[]; dopo: Punto[]; onConferma: () => void; onAnnulla: () => void }) {
  const tutti = [...prima, ...dopo];
  const minX = Math.min(...tutti.map((p) => p.x)), minY = Math.min(...tutti.map((p) => p.y));
  const w = Math.max(Math.max(...tutti.map((p) => p.x)) - minX, 0.5);
  const h = Math.max(Math.max(...tutti.map((p) => p.y)) - minY, 0.5);
  const sc = Math.min(280 / w, 280 / h);
  const q = (p: Punto) => `${10 + (p.x - minX) * sc},${10 + (p.y - minY) * sc}`;
  const lati = dopo.map((p, i) => ({ a: p, b: dopo[(i + 1) % dopo.length] }));
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 400, background: "#0f1226", color: "#fff", display: "flex", flexDirection: "column", padding: "1rem", gap: ".75rem", overflowY: "auto" }}>
      <strong style={{ fontSize: "1.1rem" }}>Chiudi a L: controlla la stanza</strong>
      <span className="muted small">
        Con due lati presi ho ricavato il quarto angolo, supponendo angoli retti. In bianco la stanza ricavata, tratteggiata la misura originale.
        Se non è come la stanza vera, annulla e misura tutti gli angoli.
      </span>
      <svg viewBox="0 0 300 300" style={{ width: "100%", maxWidth: 420, alignSelf: "center", background: "rgba(255,255,255,.05)", borderRadius: 12 }}>
        <polyline points={prima.map(q).join(" ")} fill="none" stroke="#fbbf24" strokeWidth={2} strokeDasharray="5 4" />
        <polygon points={dopo.map(q).join(" ")} fill="rgba(255,255,255,.08)" stroke="#fff" strokeWidth={2} />
        {dopo.map((p, i) => {
          const [x, y] = q(p).split(",").map(Number);
          return <circle key={i} cx={x} cy={y} r={4} fill="#4ade80" />;
        })}
      </svg>
      <span className="small">
        {lati.map((l, i) => fmtMetri(distanza(l.a, l.b))).join(" · ")}
      </span>
      <div style={{ display: "flex", gap: ".5rem" }}>
        <button type="button" className="secondary" onClick={onAnnulla}>Annulla</button>
        <button type="button" onClick={onConferma}>Conferma e continua</button>
      </div>
    </div>
  );
}
