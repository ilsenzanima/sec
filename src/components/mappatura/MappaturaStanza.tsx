"use client";

import { useEffect, useMemo, useState } from "react";
import MisuraAR from "./MisuraAR";
import Piantina from "./Piantina";
import CorreggiPiantina from "./CorreggiPiantina";
import ApertureEditor from "./ApertureEditor";
import {
  area,
  fmtMetri,
  fmtMq,
  perimetro,
  puntiDaLati,
  distanza,
  type Apertura,
  type Punto,
} from "@/lib/mappatura/geometria";
import { esportaPdf } from "@/lib/mappatura/pdf";
import { isNativeArAvailable } from "@/lib/native-ar";

type Supporto = { ok: boolean; motivo: string; dettagli: string[] };
type Riga = { lato: string; angolo: string };

// Browser "dentro un'altra app" (link aperto da chat, GitHub, ecc.): niente AR
function browserIncorporato(ua: string) {
  return /; wv\)|FBAN|FBAV|Instagram|Line\/|GSA\/|Telegram|WhatsApp/i.test(ua);
}

// Controlla PRIMA di avviare se il telefono/browser può fare la realtà aumentata
// e spiega con chiarezza il motivo se non si può.
function useSupportoAR(): Supporto | null {
  const [s, setS] = useState<Supporto | null>(null);
  useEffect(() => {
    const ua = navigator.userAgent;
    const chrome = /Chrome\/(\d+)/.exec(ua)?.[1];
    const dettagli = [
      `HTTPS: ${window.isSecureContext ? "sì" : "NO"}`,
      `WebXR nel browser: ${navigator.xr ? "sì" : "NO"}`,
      `Android: ${/Android/i.test(ua) ? "sì" : "NO"}`,
      `Versione Chrome: ${chrome ?? "non è Chrome"}`,
      `Browser dentro un'altra app: ${browserIncorporato(ua) ? "SÌ" : "no"}`,
    ];
    const fine = (ok: boolean, motivo: string, extra?: string) =>
      setS({ ok, motivo, dettagli: extra ? [...dettagli, extra] : dettagli });

    // Dentro l'app Android si usa la misura nativa (ARCore): il WebXR non serve
    isNativeArAvailable().then((nativo) => {
      if (nativo) fine(true, "", "App Android: misura nativa ARCore: sì");
      else controlloWeb();
    });
    function controlloWeb() {
    if (!window.isSecureContext) {
      fine(false, "La pagina non è in HTTPS: la fotocamera AR funziona solo con un indirizzo sicuro (https://).");
    } else if (/iPhone|iPad|iPod/i.test(ua)) {
      fine(false, "Su iPhone e iPad il browser non supporta la realtà aumentata web. Usa l'inserimento manuale.");
    } else if (!navigator.xr) {
      fine(
        false,
        browserIncorporato(ua)
          ? "Stai usando un browser dentro un'altra app (es. link aperto da una chat). Apri questo indirizzo direttamente in Chrome."
          : "Questo browser non supporta la realtà aumentata (WebXR). Usa Chrome aggiornato su Android.",
      );
    } else {
      navigator.xr
        .isSessionSupported("immersive-ar")
        .then((ok) =>
          fine(
            ok,
            ok
              ? ""
              : "Chrome dice che questo telefono non può fare AR web. Di solito manca o è vecchio \"Google Play Services per AR\" (ARCore): installalo o aggiornalo dal Play Store, poi riapri la pagina.",
            `Supporto immersive-ar: ${ok ? "sì" : "NO"}`,
          ),
        )
        .catch((e) => fine(false, "Non riesco a verificare la compatibilità AR di questo dispositivo.", `Errore: ${e}`));
    }
    }
  }, []);
  return s;
}

// Con 4 angoli: in un rettangolo le due diagonali sono uguali. Se differiscono molto, i punti
// sono probabilmente imprecisi (oppure la stanza non è rettangolare: in quel caso va bene così).
function ControlloDiagonali({ punti }: { punti: Punto[] }) {
  const d1 = distanza(punti[0], punti[2]);
  const d2 = distanza(punti[1], punti[3]);
  const diff = Math.abs(d1 - d2);
  const sospetto = diff > 0.05 && (diff / Math.max(d1, d2)) * 100 > 2;
  return (
    <p className={sospetto ? "error" : "muted small"}>
      Controllo diagonali: {fmtMetri(d1)} e {fmtMetri(d2)} (differenza {Math.round(diff * 100)} cm).{" "}
      {sospetto
        ? "Se la stanza è rettangolare le diagonali dovrebbero essere uguali: i punti potrebbero essere imprecisi, ripeti la misura con più luce."
        : "Coerente con un rettangolo."}
    </p>
  );
}

const num = (v: string) => parseFloat(v.replace(",", "."));

export default function MappaturaStanza() {
  const supporto = useSupportoAR();
  const [modo, setModo] = useState<"ar" | "manuale">("ar");
  const [nome, setNome] = useState("");
  const [puntiAR, setPuntiAR] = useState<Punto[] | null>(null);
  const [dubbi, setDubbi] = useState<number[]>([]); // angoli presi con tracciamento ridotto
  // Correzioni a mano: valgono solo per la misura da cui partono (se ne fai una nuova si azzerano)
  // Porte e finestre: come le correzioni, valgono per la misura corrente
  const [ap, setAp] = useState<{ base: Punto[] | null; items: Apertura[] } | null>(null);
  const [mod, setMod] = useState<{ base: Punto[] | null; punti: Punto[] } | null>(null);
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

  const base = modo === "ar" ? puntiAR : (manuale?.punti ?? null);
  const punti = mod && mod.base === base ? mod.punti : base;
  const aperture = ap && ap.base === base ? ap.items : [];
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
            {supporto && !supporto.ok && <p className="error">{supporto.motivo} Intanto puoi usare l&apos;inserimento manuale.</p>}
            {supporto && (
              <details className="small">
                <summary>Dettagli tecnici (per capire perché)</summary>
                <ul>
                  {supporto.dettagli.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </details>
            )}
            {supporto?.ok && (
              <>
                <ol className="istruzioni">
                  <li>Premi il pulsante e consenti l&apos;uso della fotocamera.</li>
                  <li>Muovi lentamente il telefono finché il puntino al centro diventa ben visibile.</li>
                  <li>Allinea il puntino con un angolo della stanza (meglio dove la parete incontra il pavimento) e tocca lo schermo (nell'app Android: premi <strong>Fissa punto</strong>).</li>
                  <li>Vai all&apos;angolo successivo, sempre nello stesso senso, fino all&apos;ultimo. Poi premi <strong>Fine</strong>.</li>
                </ol>
                <p className="muted small">
                  Precisione indicativa: circa 1-3 cm in buone condizioni (luce buona, superfici non lisce),
                  ma può essere peggiore. Per le misure importanti ricontrolla con il metro.
                </p>
                <MisuraAR
                  onFine={(pts, d) => {
                    setPuntiAR(pts);
                    setDubbi(d ?? []);
                  }}
                />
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
          {modo === "ar" && dubbi.length > 0 && !(mod && mod.base === base) && (
            <p className="error">
              {dubbi.length === 1 ? "Un angolo è stato preso" : `${dubbi.length} angoli sono stati presi`} con tracciamento
              ridotto (in arancione sul disegno): potrebbero essere fuori posto. Trascinali nella posizione giusta o correggi le misure sotto.
            </p>
          )}
          <Piantina
            punti={punti}
            dubbi={modo === "ar" ? dubbi : []}
            aperture={aperture}
            nome={nome}
            onSposta={(i, nuovo) => setMod({ base, punti: punti.map((q, j) => (j === i ? nuovo : q)) })}
          />
          <ApertureEditor punti={punti} aperture={aperture} onChange={(items) => setAp({ base, items })} />
          <CorreggiPiantina
            punti={punti}
            modificata={!!(mod && mod.base === base)}
            onChange={(pts) => setMod({ base, punti: pts })}
            onRipristina={() => setMod(null)}
          />
          <p>
            <strong>Area:</strong> {fmtMq(area(punti))} · <strong>Perimetro:</strong> {fmtMetri(perimetro(punti))}
          </p>
          {punti.length === 4 && <ControlloDiagonali punti={punti} />}
          <button type="button" onClick={() => esportaPdf(punti, nome, metodo, aperture)}>
            Scarica PDF
          </button>
        </div>
      )}
    </>
  );
}
