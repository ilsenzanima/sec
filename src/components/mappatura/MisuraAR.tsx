"use client";

import { useEffect, useRef, useState } from "react";
import { isNativeArAvailable, measurePoints } from "@/lib/native-ar";
import { distanza, fmtMetri, type Punto } from "@/lib/mappatura/geometria";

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
  onFine: (punti: Punto[], dubbi?: number[]) => void;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const controlliRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sessioneRef = useRef<XRSession | null>(null);
  const puntiRef = useRef<Punto[]>([]);
  const ultimoHitRef = useRef<Punto | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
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
    // Nell'app Android: schermata AR nativa (ARCore). Nel browser: WebXR come prima.
    if (await isNativeArAvailable()) {
      try {
        const pts = await measurePoints(3);
        if (pts) onFine(pts.punti, pts.dubbi);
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
        // Tocco entro ~2 cm dal primo punto: chiude la stanza (il punto non viene aggiunto)
        if (pts.length >= 3 && distanza(hit, pts[0]) <= 0.02) {
          session.end().catch(() => {});
          return;
        }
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
  return (
    <>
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
                  : "Vai all'angolo successivo e tocca. Servono almeno 3 punti. Per chiudere, tocca sul primo punto."}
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
