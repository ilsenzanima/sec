"use client";

import { useEffect, useMemo, useState } from "react";
import MisuraAR from "./MisuraAR";
import Piantina from "./Piantina";
import {
  area,
  fmtMetri,
  fmtMq,
  perimetro,
  puntiDaLati,
  type Punto,
} from "@/lib/mappatura/geometria";
import { esportaPdf } from "@/lib/mappatura/pdf";

type Supporto = { ok: boolean; motivo: string };
type Riga = { lato: string; angolo: string };

// Controlla PRIMA di avviare se il telefono/browser può fare la realtà aumentata
function useSupportoAR(): Supporto | null {
  const [s, setS] = useState<Supporto | null>(null);
  useEffect(() => {
    if (!window.isSecureContext) {
      setS({ ok: false, motivo: "La pagina non è in HTTPS: la fotocamera AR funziona solo con un indirizzo sicuro (https://)." });
    } else if (!navigator.xr) {
      setS({ ok: false, motivo: "Questo browser non supporta la realtà aumentata (WebXR). Serve Chrome su un telefono Android compatibile con ARCore. Su iPhone non è disponibile." });
    } else {
      navigator.xr
        .isSessionSupported("immersive-ar")
        .then((ok) =>
          setS(ok
            ? { ok: true, motivo: "" }
            : { ok: false, motivo: "Questo dispositivo non supporta la misura in realtà aumentata (serve ARCore su Android)." }),
        )
        .catch(() => setS({ ok: false, motivo: "Non riesco a verificare la compatibilità AR di questo dispositivo." }));
    }
  }, []);
  return s;
}

const num = (v: string) => parseFloat(v.replace(",", "."));

export default function MappaturaStanza() {
  const supporto = useSupportoAR();
  const [modo, setModo] = useState<"ar" | "manuale">("ar");
  const [nome, setNome] = useState("");
  const [puntiAR, setPuntiAR] = useState<Punto[] | null>(null);
  const [righe, setRighe] = useState<Riga[]>(
    Array.from({ length: 4 }, () => ({ lato: "", angolo: "90" })),
  );

  // Se l'AR non è disponibile si passa da soli all'inserimento manuale
  useEffect(() => {
    if (supporto && !supporto.ok) setModo("manuale");
  }, [supporto]);

  // Ripiego manuale: dai lati e dagli angoli ricostruiamo i punti
  const manuale = useMemo(() => {
    const lati = righe.map((r) => num(r.lato));
    if (lati.length < 3 || lati.some((l) => !(l > 0))) return null;
    const angoli = righe.map((r) => (isNaN(num(r.angolo)) ? 90 : num(r.angolo)));
    return puntiDaLati(lati, angoli);
  }, [righe]);

  const punti = modo === "ar" ? puntiAR : (manuale?.punti ?? null);
  const metodo = modo === "ar" ? "realtà aumentata" : "inserimento manuale";

  function aggiorna(i: number, campo: keyof Riga, v: string) {
    setRighe((rs) => rs.map((r, j) => (j === i ? { ...r, [campo]: v } : r)));
  }

  return (
    <>
      <h1>Mappatura stanza</h1>
      <p className="muted">Disegna la piantina della stanza e scaricala in PDF.</p>

      <div className="card stack">
        <label>
          Nome della stanza
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Es. Soggiorno" />
        </label>

        <div className="tabs">
          <button type="button" className={modo === "ar" ? "tab attiva" : "tab"} onClick={() => setModo("ar")}>
            Con la fotocamera (AR)
          </button>
          <button type="button" className={modo === "manuale" ? "tab attiva" : "tab"} onClick={() => setModo("manuale")}>
            Inserimento manuale
          </button>
        </div>

        {modo === "ar" && (
          <div className="stack">
            {supporto === null && <p className="muted">Controllo compatibilità…</p>}
            {supporto && !supporto.ok && <p className="error">{supporto.motivo} Usa l&apos;inserimento manuale.</p>}
            {supporto?.ok && (
              <>
                <ol className="istruzioni">
                  <li>Premi il pulsante e consenti l&apos;uso della fotocamera.</li>
                  <li>Muovi lentamente il telefono finché il puntino al centro diventa ben visibile.</li>
                  <li>Allinea il puntino con un angolo della stanza (meglio dove la parete incontra il pavimento) e tocca lo schermo.</li>
                  <li>Vai all&apos;angolo successivo, sempre nello stesso senso, fino all&apos;ultimo. Poi premi <strong>Fine</strong>.</li>
                </ol>
                <p className="muted small">
                  Precisione indicativa: circa 1-3 cm in buone condizioni (luce buona, superfici non lisce),
                  ma può essere peggiore. Per le misure importanti ricontrolla con il metro.
                </p>
                <MisuraAR onFine={setPuntiAR} />
              </>
            )}
          </div>
        )}

        {modo === "manuale" && (
          <div className="stack">
            <p className="muted small">
              Parti da un angolo e cammina lungo le pareti. Per ogni lato scrivi la lunghezza in metri e
              di quanto giri dopo quel lato (90 = angolo retto verso destra, -90 = verso sinistra).
            </p>
            {righe.map((r, i) => (
              <div key={i} className="riga-lato">
                <span className="n">{i + 1}</span>
                <label>
                  Lato (m)
                  <input inputMode="decimal" value={r.lato} onChange={(e) => aggiorna(i, "lato", e.target.value)} placeholder="Es. 4,20" />
                </label>
                {i < righe.length - 1 && (
                  <label>
                    Angolo dopo (°)
                    <input inputMode="decimal" value={r.angolo} onChange={(e) => aggiorna(i, "angolo", e.target.value)} />
                  </label>
                )}
                {righe.length > 3 && (
                  <button type="button" className="secondary piccolo" onClick={() => setRighe((rs) => rs.filter((_, j) => j !== i))}>
                    Togli
                  </button>
                )}
              </div>
            ))}
            <button type="button" className="secondary" onClick={() => setRighe((rs) => [...rs, { lato: "", angolo: "90" }])}>
              + Aggiungi lato
            </button>
            {manuale && manuale.scartoChiusura > 0.05 && (
              <p className="error">
                La figura non si chiude: mancano {fmtMetri(manuale.scartoChiusura)} per tornare al punto di partenza.
                Controlla lunghezze e angoli.
              </p>
            )}
          </div>
        )}
      </div>

      {punti && punti.length >= 3 && (
        <div className="card stack" style={{ marginTop: "1rem" }}>
          <h2>{nome.trim() || "Piantina"}</h2>
          <Piantina punti={punti} />
          <p>
            <strong>Area:</strong> {fmtMq(area(punti))} · <strong>Perimetro:</strong> {fmtMetri(perimetro(punti))}
          </p>
          <button type="button" onClick={() => esportaPdf(punti, nome, metodo)}>
            Scarica PDF
          </button>
        </div>
      )}
    </>
  );
}
