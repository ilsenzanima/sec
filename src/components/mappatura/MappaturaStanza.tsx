"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MisuraAR from "./MisuraAR";
import Piantina from "./Piantina";
import CorreggiPiantina from "./CorreggiPiantina";
import ApertureEditor from "./ApertureEditor";
import EditorPianta from "./EditorPianta";
import {
  area,
  fmtMetri,
  impostaUnita,
  type Unita,
  fmtMq,
  perimetro,
  puntiDaLati,
  distanza,
  type Punto,
} from "@/lib/mappatura/geometria";
import {
  aggiungiStanza,
  cambiaPuntiProg,
  creaStanza,
  dividiLatoProg,
  impostaSpessore,
  leggiProgetto,
  normalizzaMuri,
  progettoVuoto,
  riagganciaApertura,
  riepilogo,
  spessoreDi,
  spostaPuntoProg,
  stanzaCondivisa,
  type Progetto,
  type StatoLato,
  type Stanza,
} from "@/lib/mappatura/progetto";
import { apertureDaVicini, posizionaAccanto } from "@/lib/mappatura/editor";
import { esportaPdf } from "@/lib/mappatura/pdf";
import { aMondo } from "@/lib/mappatura/aggancio";
import { isNativeArAvailable } from "@/lib/native-ar";
import { caricaProgetto, rinominaProgetto, salvaDati } from "@/lib/mappatura/progetti-online";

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

// ---- Passo 1: dare la forma alla stanza (AR oppure inserimento manuale) ----
function Cattura({
  nomeIniziale,
  onForma,
  onAnnulla,
}: {
  nomeIniziale: string;
  onForma: (nome: string, punti: Punto[], metodo: string, dubbi: number[]) => void;
  onAnnulla?: () => void;
}) {
  const supporto = useSupportoAR();
  const [modo, setModo] = useState<"ar" | "manuale">("ar");
  const [nome, setNome] = useState(nomeIniziale);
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

  function aggiorna(i: number, campo: keyof Riga, v: string) {
    setRighe((rs) => rs.map((r, j) => (j === i ? { ...r, [campo]: v } : r)));
  }

  return (
    <div className="card stack">
      <label>
        Nome della stanza
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Es. Soggiorno" />
      </label>
      <p className="muted small" style={{ margin: 0 }}>
        Dai prima la forma della stanza, anche con misure a occhio: poi le correggi col metro, una alla volta.
      </p>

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
                <li>Una parete curva? Fissa alcuni punti lungo la curva: diventa una serie di tratti dritti.</li>
              </ol>
              <p className="muted small">
                Precisione indicativa: circa 1-3 cm in buone condizioni (luce buona, superfici non lisce),
                ma può essere peggiore. Per le misure importanti ricontrolla con il metro.
              </p>
              <MisuraAR onFine={(pts, d) => onForma(nome, pts, "realtà aumentata", d ?? [])} />
            </>
          )}
        </div>
      )}

      {modo === "manuale" && (
        <div className="stack">
          <p className="muted small">
            Parti da un angolo e cammina lungo le pareti. Per ogni lato scrivi la lunghezza in metri e
            di quanto giri dopo quel lato (90 = angolo retto verso destra, -90 = verso sinistra).
            Una parete curva si inserisce come più lati corti.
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
          {righe.length > 3 && (
            <button type="button" className="secondary" onClick={() => setRighe((rs) => rs.slice(0, -1))}>
              Annulla ultimo lato
            </button>
          )}
          {manuale && manuale.scartoChiusura <= 0.02 && (
            <p className="small" style={{ color: "#5be3a0" }}>✓ La figura si chiude (scarto entro 2 cm).</p>
          )}
          {manuale && manuale.scartoChiusura > 0.05 && (
            <p className="error">
              La figura non si chiude: mancano {fmtMetri(manuale.scartoChiusura)} per tornare al punto di partenza.
              Controlla lunghezze e angoli.
            </p>
          )}
          <button type="button" disabled={!manuale} onClick={() => manuale && onForma(nome, manuale.punti, "inserimento manuale", [])}>
            Usa questa forma
          </button>
        </div>
      )}
      {onAnnulla && (
        <button type="button" className="secondary" onClick={onAnnulla}>
          Annulla
        </button>
      )}
    </div>
  );
}

// ---- Passi 2-3: misure da verificare + porte e finestre ----
type ApplicaFn = (fn: (p: Progetto) => Progetto, chiave?: string) => void;

// Spessore di un muro in cm; si conferma uscendo dal campo (o con Invio)
function SpessoreMuro({ valoreM, onCambia }: { valoreM: number; onCambia: (m: number) => void }) {
  const cm = Math.round(valoreM * 1000) / 10;
  return (
    <input
      key={cm}
      inputMode="decimal"
      defaultValue={String(cm).replace(".", ",")}
      aria-label="Spessore del muro in cm"
      onBlur={(e) => {
        const v = num(e.target.value) / 100;
        if (v > 0 && v <= 1 && Math.abs(v - valoreM) > 1e-9) onCambia(v);
        else e.target.value = String(cm).replace(".", ",");
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

function EditorStanza({
  s,
  prog,
  onChange,
  onProg,
  onInizio,
  focus,
}: {
  s: Stanza;
  prog: Progetto;
  onChange: (s: Stanza, chiave?: string) => void;
  onProg: ApplicaFn;
  onInizio: () => void;
  focus?: "misure" | "aperture";
}) {
  // dal menu della stanza: "Porte e finestre" apre direttamente quella sezione
  const rifAperture = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus === "aperture") rifAperture.current?.scrollIntoView({ block: "start" });
  }, [focus]);
  const n = s.punti.length;
  const verificati = s.stati.filter((x) => x === "verificata").length;
  const modificata = s.punti.some((p, i) => p.x !== s.originali[i]?.x || p.y !== s.originali[i]?.y);
  const spessori = s.muri.map((id) => spessoreDi(prog, id));

  function cambiaPunti(pts: Punto[], ver: number[], inv: number[] = []) {
    onProg((p) => cambiaPuntiProg(p, s.id, pts, ver, inv));
  }

  return (
    <div className="card stack" style={{ marginTop: "1rem" }}>
      <label>
        Nome della stanza
        <input value={s.nome} onChange={(e) => onChange({ ...s, nome: e.target.value }, "t:nome")} placeholder="Es. Soggiorno" />
      </label>
      {s.dubbi.length > 0 && (
        <p className="error">
          {s.dubbi.length === 1 ? "Un angolo è stato preso" : `${s.dubbi.length} angoli sono stati presi`} con tracciamento
          ridotto (in arancione sul disegno): potrebbero essere fuori posto. Trascinali nella posizione giusta o correggi le misure sotto.
        </p>
      )}
      <Piantina
        punti={s.punti}
        dubbi={s.dubbi}
        aperture={[...s.aperture, ...apertureDaVicini(prog, s.id)]}
        nome={s.nome}
        stati={s.stati}
        spessori={spessori}
        onInizio={onInizio}
        onFine={() => onProg((p) => normalizzaMuri(p), "drag")}
        onSposta={(i, nuovo) => onProg((p) => spostaPuntoProg(p, s.id, i, nuovo), "drag")}
        onApertura={(id, centro) =>
          onProg((p) => ({ ...p, stanze: p.stanze.map((r) => (r.id === s.id ? riagganciaApertura(r, id, centro) : r)) }), "drag")
        }
      />
      <p className="small" style={{ margin: 0 }}>
        <span style={{ color: "#5be3a0" }}>━ verificata</span> (misurata col metro) ·{" "}
        <span style={{ color: "#8f7df5" }}>┅ abbozzata</span> (a occhio) — <strong>{verificati} di {n}</strong> lati verificati.
        {s.aperture.length > 0 && " Porte e finestre si possono trascinare sul disegno: restano attaccate al muro più vicino."}
      </p>
      <CorreggiPiantina
        punti={s.punti}
        stati={s.stati}
        modificata={modificata}
        onChange={cambiaPunti}
        onStato={(lato, stato) => onChange({ ...s, stati: s.stati.map((x, i) => (i === lato ? stato : x)) })}
        onRipristina={() =>
          onProg((p) =>
            cambiaPuntiProg(
              p,
              s.id,
              s.originali,
              [],
              s.punti.map((_, i) => i),
            ),
          )
        }
      />
      <details className="stack">
        <summary>Pareti curve: dividi un lato in due</summary>
        <div className="stack" style={{ marginTop: ".75rem" }}>
          <p className="muted small">
            Una parete curva si approssima a tratti dritti. Dividi un lato a metà con un nuovo angolo, poi trascinalo sul
            disegno nella posizione giusta. Ripeti quanto serve.
          </p>
          {s.punti.map((_, i) => (
            <div key={i} className="riga-lato">
              <span style={{ flex: 1 }}>
                Lato {i + 1} ({fmtMetri(distanza(s.punti[i], s.punti[(i + 1) % n]))})
              </span>
              <button type="button" className="secondary piccolo" onClick={() => onProg((p) => normalizzaMuri(dividiLatoProg(p, s.id, i)))}>
                Dividi
              </button>
            </div>
          ))}
        </div>
      </details>
      <details className="stack">
        <summary>Spessore dei muri</summary>
        <div className="stack" style={{ marginTop: ".75rem" }}>
          <p className="muted small">
            Lo spessore (in cm) si vede nel disegno. Un muro in comune con un&apos;altra stanza ha lo stesso spessore per entrambe.
            I calcoli dei materiali non cambiano.
          </p>
          {s.punti.map((_, i) => {
            const altra = stanzaCondivisa(prog, s.id, i);
            return (
              <div key={i} className="riga-lato">
                <span style={{ flex: 1 }} className="small">
                  Lato {i + 1}
                  {altra ? ` · condiviso con «${altra.nome.trim() || "Senza nome"}»` : ""}
                </span>
                <div style={{ width: "6rem" }}>
                  <SpessoreMuro valoreM={spessori[i]} onCambia={(m) => onProg((p) => impostaSpessore(p, s.muri[i], m), "t:spessore")} />
                </div>
                <span className="small">cm</span>
              </div>
            );
          })}
        </div>
      </details>
      <div ref={rifAperture}>
        <ApertureEditor key={focus ?? "x"} aperto={focus === "aperture"} punti={s.punti} aperture={s.aperture} onChange={(items) => onChange({ ...s, aperture: items })} />
      </div>
      <p>
        <strong>Area:</strong> {fmtMq(area(s.punti))} · <strong>Perimetro:</strong> {fmtMetri(perimetro(s.punti))}
      </p>
      {n === 4 && <ControlloDiagonali punti={s.punti} />}
      <button type="button" onClick={() => esportaPdf(s.punti, s.nome, s.metodo, s.aperture)}>
        Scarica PDF di questa stanza
      </button>
    </div>
  );
}

// ---- Rilievo: più stanze, salvate online nel progetto ----
type StatoSalv = "salvato" | "salvo" | "errore" | "conflitto";

export default function MappaturaStanza({ progettoId }: { progettoId: string }) {
  const [prog, setProg] = useState<Progetto>(progettoVuoto());
  // Storico per Annulla / Ripeti: copie del progetto (le modifiche creano sempre un progetto nuovo, quindi basta tenerle)
  const progRef = useRef<Progetto>(prog);
  const passato = useRef<Progetto[]>([]);
  const futuro = useRef<Progetto[]>([]);
  const ultimaChiave = useRef<string | null>(null);
  const timerChiave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [conteggi, setConteggi] = useState({ u: 0, r: 0 });
  const [nomeProg, setNomeProg] = useState("");
  const [caricato, setCaricato] = useState(false);
  const [errCarica, setErrCarica] = useState<string | null>(null);
  const [statoSalv, setStatoSalv] = useState<StatoSalv>("salvato");
  const [nuova, setNuova] = useState(false); // mostra il passo "forma della nuova stanza"
  const [msg, setMsg] = useState<string | null>(null);
  const [confermaElimina, setConfermaElimina] = useState(false);
  const [attacca, setAttacca] = useState<{ stanza: string; lato: number } | null>(null); // la prossima stanza rilevata va accanto a questo muro
  const [editor, setEditor] = useState(true);
  // la realtà aumentata si può avviare subito (app Android o WebXR del browser)?
  const [arOk, setArOk] = useState(false);
  useEffect(() => {
    isNativeArAvailable().then((nativo) => {
      if (nativo) setArOk(true);
      else if (window.isSecureContext && navigator.xr) navigator.xr.isSessionSupported("immersive-ar").then(setArOk).catch(() => setArOk(false));
    });
  }, []); // editor a schermo intero della pianta (si apre per primo)
  // Marca di tempo dell'ultimo salvataggio noto sul server (serve a riconoscere modifiche da un altro dispositivo)
  const versioneServer = useRef<string>("");
  const modificato = useRef(false); // ci sono modifiche non ancora salvate
  const inSalvataggio = useRef(false);
  // Unità di visualizzazione (mm, cm, m): ricordata sul dispositivo. Le misure interne restano in metri.
  const [unita, setUnita] = useState<Unita>("m");
  impostaUnita(unita); // prima del disegno, così tutte le quote usano l'unità scelta
  useEffect(() => {
    const u = localStorage.getItem("mappatura-unita");
    if (u === "mm" || u === "cm" || u === "m") setUnita(u);
  }, []);
  function scegliUnita(u: Unita) {
    setUnita(u);
    try { localStorage.setItem("mappatura-unita", u); } catch { /* ok */ }
  }

  // Imposta il progetto senza toccare lo storico (caricamento, scelta della stanza)
  const impostaProg = useCallback((p: Progetto, azzeraStorico = false) => {
    progRef.current = p;
    setProg(p);
    if (azzeraStorico) {
      passato.current = [];
      futuro.current = [];
      ultimaChiave.current = null;
      setConteggi({ u: 0, r: 0 });
    }
  }, []);

  // Applica una modifica al rilievo e la ricorda per Annulla.
  // Con la stessa "chiave" più modifiche di fila (un trascinamento, la scrittura di un nome) contano come UN passo.
  const applica = useCallback((fn: (p: Progetto) => Progetto, chiave?: string) => {
    const att = progRef.current;
    const nuovo = fn(att);
    if (nuovo === att) return;
    if (!(chiave && chiave === ultimaChiave.current)) {
      passato.current.push(att);
      if (passato.current.length > 100) passato.current.shift();
      futuro.current = [];
    }
    ultimaChiave.current = chiave ?? null;
    // le scritture di testo si raggruppano solo se ravvicinate; i trascinamenti finiscono con rompiGruppo()
    if (timerChiave.current) clearTimeout(timerChiave.current);
    if (chiave?.startsWith("t:")) timerChiave.current = setTimeout(() => (ultimaChiave.current = null), 1200);
    progRef.current = nuovo;
    setProg(nuovo);
    setConteggi({ u: passato.current.length, r: 0 });
  }, []);

  const rompiGruppo = useCallback(() => {
    ultimaChiave.current = null;
  }, []);

  const annulla = useCallback(() => {
    const prima = passato.current.pop();
    if (!prima) return;
    const att = progRef.current;
    futuro.current.push(att);
    ultimaChiave.current = null;
    // resta sulla stanza che si sta guardando, se esiste ancora
    const corrente = prima.stanze.some((s) => s.id === att.corrente) ? att.corrente : prima.corrente;
    progRef.current = { ...prima, corrente };
    setProg(progRef.current);
    setConteggi({ u: passato.current.length, r: futuro.current.length });
  }, []);

  const ripeti = useCallback(() => {
    const dopo = futuro.current.pop();
    if (!dopo) return;
    const att = progRef.current;
    passato.current.push(att);
    ultimaChiave.current = null;
    const corrente = dopo.stanze.some((s) => s.id === att.corrente) ? att.corrente : dopo.corrente;
    progRef.current = { ...dopo, corrente };
    setProg(progRef.current);
    setConteggi({ u: passato.current.length, r: futuro.current.length });
  }, []);

  // Scorciatoie da tastiera: Ctrl/Cmd+Z annulla, Ctrl/Cmd+Maiusc+Z o Ctrl+Y ripete (non dentro ai campi di testo)
  useEffect(() => {
    function tasto(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); annulla(); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); ripeti(); }
    }
    window.addEventListener("keydown", tasto);
    return () => window.removeEventListener("keydown", tasto);
  }, [annulla, ripeti]);

  // Carica (o ricarica) il progetto dal server
  const carica = useCallback(async () => {
    try {
      const c = await caricaProgetto(progettoId);
      if (!c) {
        setErrCarica("Progetto non trovato. Potrebbe essere stato eliminato.");
        return;
      }
      versioneServer.current = c.updated_at;
      modificato.current = false;
      setNomeProg(c.nome);
      impostaProg(c.dati, true);
      setStatoSalv("salvato");
      setErrCarica(null);
      setCaricato(true);
    } catch (e) {
      setErrCarica(`Non riesco ad aprire il progetto: ${(e as Error).message}`);
    }
  }, [progettoId, impostaProg]);

  useEffect(() => {
    carica();
  }, [carica]);

  // Salva online, qualche istante dopo l'ultima modifica
  const salva = useCallback(async () => {
    if (inSalvataggio.current) return;
    inSalvataggio.current = true;
    setStatoSalv("salvo");
    modificato.current = false;
    try {
      const r = await salvaDati(progettoId, prog, versioneServer.current);
      if (r.stato === "ok") {
        versioneServer.current = r.updated_at;
        setStatoSalv(modificato.current ? "salvo" : "salvato");
      } else {
        setStatoSalv("conflitto");
      }
    } catch {
      modificato.current = true;
      setStatoSalv("errore");
    } finally {
      inSalvataggio.current = false;
    }
  }, [progettoId, prog]);

  const primo = useRef(true);
  useEffect(() => {
    if (!caricato) return;
    if (primo.current) {
      primo.current = false; // il primo cambiamento è il caricamento stesso
      return;
    }
    modificato.current = true;
    setStatoSalv("salvo");
    const t = setTimeout(salva, 800);
    return () => clearTimeout(t);
  }, [prog, caricato, salva]);

  // Rientrando nella pagina (cambio scheda, ritorno dall'app) prende le modifiche fatte altrove
  useEffect(() => {
    async function alRitorno() {
      if (document.visibilityState !== "visible" || !caricato || modificato.current || inSalvataggio.current) return;
      try {
        const c = await caricaProgetto(progettoId);
        if (c && c.updated_at !== versioneServer.current && !modificato.current) {
          versioneServer.current = c.updated_at;
          primo.current = true; // non rimandare subito al server ciò che abbiamo appena letto
          setNomeProg(c.nome);
          impostaProg(c.dati, true);
        }
      } catch { /* senza rete: si continua con la copia attuale */ }
    }
    document.addEventListener("visibilitychange", alRitorno);
    window.addEventListener("focus", alRitorno);
    return () => {
      document.removeEventListener("visibilitychange", alRitorno);
      window.removeEventListener("focus", alRitorno);
    };
  }, [progettoId, caricato, impostaProg]);

  async function cambiaNome(n: string) {
    setNomeProg(n);
  }
  async function salvaNome() {
    try {
      await rinominaProgetto(progettoId, nomeProg.trim() || "Senza nome");
    } catch (e) {
      setMsg(`Non riesco a rinominare il progetto: ${(e as Error).message}`);
    }
  }

  const corrente = prog.stanze.find((s) => s.id === prog.corrente) ?? null;
  const { righe, areaTotale } = useMemo(() => riepilogo(prog), [prog]);

  function aggiornaStanza(s: Stanza, chiave?: string) {
    applica((p) => ({ ...p, stanze: p.stanze.map((x) => (x.id === s.id ? s : x)) }), chiave);
  }

  function scegliStanza(id: string) {
    if (progRef.current.corrente !== id) impostaProg({ ...progRef.current, corrente: id });
  }

  function nuovaForma(nome: string, punti: Punto[], metodo: string, dubbi: number[]) {
    const s = creaStanza(nome.trim() || `Stanza ${prog.stanze.length + 1}`, punti, metodo, dubbi);
    const att = attacca;
    applica((p) => {
      const q = aggiungiStanza(p, s);
      return (att && posizionaAccanto(q, s.id, att)) || q;
    });
    setAttacca(null);
    setNuova(false);
    setMsg(null);
    setEditor(true);
  }

  function elimina() {
    if (!corrente) return;
    // I muri condivisi restano alla stanza vicina; quelli senza più lati vengono tolti da normalizzaMuri
    applica((p) => {
      const stanze = p.stanze.filter((x) => x.id !== corrente.id);
      return normalizzaMuri({ ...p, stanze, corrente: stanze[0]?.id ?? null });
    });
    setConfermaElimina(false);
  }

  function esporta() {
    const blob = new Blob([JSON.stringify(prog, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rilievo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importa(file: File | undefined) {
    if (!file) return;
    const letto = leggiProgetto(await file.text());
    if (!letto || letto.stanze.length === 0) {
      setMsg("Il file non è un rilievo valido (o non contiene stanze).");
      return;
    }
    // Le stanze del file si AGGIUNGONO a quelle presenti: non si cancella nulla
    const presenti = new Set(prog.stanze.map((s) => s.id));
    const suffisso = Date.now().toString(36);
    // anche gli id dei muri si rinnovano: le stanze importate non si agganciano per errore a quelle presenti
    const rinomina = (id: string) => `${id}-i${suffisso}`;
    const nuove = letto.stanze.map((s) => ({
      ...(presenti.has(s.id) ? { ...s, id: rinomina(s.id) } : s),
      muri: s.muri.map(rinomina),
    }));
    const muriNuovi = letto.muri.map((m) => ({ ...m, id: rinomina(m.id) }));
    applica((p) => {
      // le stanze importate vanno a destra di quelle presenti (la loro posizione nel file riguarda un altro progetto)
      const maxX = p.stanze.length ? Math.max(...p.stanze.flatMap((s) => s.punti.map((q) => aMondo(s, q).x))) + 1 : 0;
      const minX = Math.min(...nuove.flatMap((s) => s.punti.map((q) => aMondo(s, q).x)));
      const spostate = p.stanze.length ? nuove.map((s) => ({ ...s, origine: { x: s.origine.x + maxX - minX, y: s.origine.y } })) : nuove;
      return { ...p, stanze: [...p.stanze, ...spostate], muri: [...p.muri, ...muriNuovi], corrente: nuove[0].id };
    });
    setNuova(false);
    setMsg(`Importate ${nuove.length} stanze.`);
  }

  // Parti della pagina riusate anche nel pannello dell'editor (così non si esce dal canvas)
  const riepilogoJsx = (
    <>
      {prog.stanze.length > 0 && (
        <div className="card stack" style={{ marginTop: "1rem" }}>
          <h2>Riepilogo rilievo</h2>
          <div className="stack" style={{ gap: ".5rem" }}>
            {righe.map((r) => (
              <div key={r.id} className="riga-lato" style={{ alignItems: "center" }}>
                <span style={{ flex: 1 }}>
                  <strong>{r.nome}</strong>
                  <br />
                  <span className="muted small">
                    {fmtMq(r.area)} · perimetro {fmtMetri(r.perimetro)} · {r.verificati}/{r.lati} lati verificati
                    {r.aperture ? ` · ${r.aperture} aperture` : ""}
                  </span>
                </span>
              </div>
            ))}
          </div>
          <p>
            <strong>Totale:</strong> {fmtMq(areaTotale)} in {righe.length} {righe.length === 1 ? "stanza" : "stanze"}
          </p>
        </div>
      )}
    </>
  );
  const salvataggioJsx = (
      <div className="card stack" style={{ marginTop: "1rem" }}>
        <h2>Salvataggio</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Il progetto si salva da solo online e lo trovi sia dal sito sia dall&apos;app. Il file .json è una copia di
          sicurezza che puoi esportare e reimportare quando vuoi.
        </p>
        <div className="riga-lato">
          <button type="button" className="secondary" onClick={esporta} disabled={prog.stanze.length === 0}>
            Esporta (file .json)
          </button>
          <label className="importa">
            <span className="bottone-finto">Importa da file</span>
            <input type="file" accept="application/json,.json" hidden onChange={(e) => { importa(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
      </div>
  );

  const pannelloEditor = (sezione: "stanza" | "riepilogo" | "salvataggio", focus?: "misure" | "aperture") => {
    if (sezione === "riepilogo") return prog.stanze.length > 0 ? riepilogoJsx : <p className="muted">Nessuna stanza nel progetto.</p>;
    if (sezione === "salvataggio")
      return (
        <>
          <label>
            Nome del progetto
            <input aria-label="Nome del progetto" value={nomeProg} onChange={(e) => cambiaNome(e.target.value)} onBlur={salvaNome} />
          </label>
          <p className="small" style={{ color: statoSalv === "salvato" ? "#5be3a0" : statoSalv === "salvo" ? undefined : "#ff7b7b" }}>
            {statoSalv === "salvato" && "✓ Salvato online"}
            {statoSalv === "salvo" && "Salvataggio in corso…"}
            {statoSalv === "errore" && "Non riesco a salvare (connessione?). Riprovo alla prossima modifica: intanto usa «Esporta»."}
            {statoSalv === "conflitto" && (
              <>
                Questo progetto è stato modificato da un altro dispositivo. Per non perdere nulla non ho sovrascritto.{" "}
                <button type="button" className="piccolo" onClick={() => { primo.current = true; carica(); }}>Ricarica la versione online</button>
              </>
            )}
          </p>
          {msg && <p className="error">{msg}</p>}
          {salvataggioJsx}
        </>
      );
    return (
      <>
        <label>
          Stanza
          <select value={prog.corrente ?? ""} onChange={(e) => scegliStanza(e.target.value)} disabled={prog.stanze.length === 0}>
            {prog.stanze.length === 0 && <option value="">Nessuna stanza</option>}
            {prog.stanze.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome.trim() || "Senza nome"}
              </option>
            ))}
          </select>
        </label>
        {corrente ? <EditorStanza s={corrente} prog={prog} onChange={aggiornaStanza} onProg={applica} onInizio={rompiGruppo} focus={focus} /> : <p className="muted">Aggiungi una stanza dal disegno.</p>}
      </>
    );
  };

  const mostraCattura = nuova || (caricato && prog.stanze.length === 0 && !editor);

  return (
    <>
      <p className="small" style={{ margin: 0 }}>
        <Link href="/mappatura-stanza">← Tutti i progetti</Link>
      </p>
      {errCarica && <p className="error">{errCarica}</p>}
      {caricato && editor && (
        <EditorPianta
          prog={prog}
          onApplica={applica}
          onInizio={rompiGruppo}
          onSeleziona={scegliStanza}
          annulla={annulla}
          ripeti={ripeti}
          puoAnnullare={conteggi.u > 0}
          puoRipetere={conteggi.r > 0}
          stato={statoSalv}
          unita={unita}
          onUnita={scegliUnita}
          onRileva={(att) => {
            setAttacca(att ?? null);
            // con l'AR disponibile la fotocamera parte subito (il tocco appena fatto è il permesso dell'utente); altrimenti pagina di rilievo
            const avvia = document.querySelector<HTMLButtonElement>(".ar-host > button");
            if (arOk && avvia) avvia.click();
            else { setEditor(false); setNuova(true); }
          }}
          renderPannello={pannelloEditor}
        />
      )}
      {caricato && editor && (
        <div className="ar-host">
          <MisuraAR onFine={(pts, d) => nuovaForma("", pts, "realtà aumentata", d ?? [])} />
        </div>
      )}
      {!caricato && !errCarica && <p className="muted">Apro il progetto…</p>}
      {caricato && (
        <>
      <input
        aria-label="Nome del progetto"
        value={nomeProg}
        onChange={(e) => cambiaNome(e.target.value)}
        onBlur={salvaNome}
        style={{ fontSize: "1.5rem", fontWeight: 600, marginTop: ".5rem" }}
      />
      <p className="muted">Disegna la forma, correggi le misure col metro, aggiungi porte e finestre. Poi passa alla stanza successiva: il progetto si salva da solo online.</p>
      <p className="small" style={{ color: statoSalv === "salvato" ? "#5be3a0" : statoSalv === "salvo" ? undefined : "#ff7b7b" }}>
        {statoSalv === "salvato" && "✓ Salvato online"}
        {statoSalv === "salvo" && "Salvataggio in corso…"}
        {statoSalv === "errore" && "Non riesco a salvare (connessione?). Riprovo alla prossima modifica: intanto usa «Esporta»."}
        {statoSalv === "conflitto" && (
          <>
            Questo progetto è stato modificato da un altro dispositivo. Per non perdere nulla non ho sovrascritto.{" "}
            <button type="button" className="piccolo" onClick={() => { primo.current = true; carica(); }}>Ricarica la versione online</button>{" "}
            (perdi le ultime modifiche fatte qui; prima puoi usare «Esporta»)
          </>
        )}
      </p>

      {prog.stanze.length > 0 && (
        <div className="tabs" style={{ marginBottom: "1rem" }}>
          {prog.stanze.map((s) => (
            <button
              key={s.id}
              type="button"
              className={!mostraCattura && s.id === prog.corrente ? "tab attiva" : "tab"}
              onClick={() => {
                scegliStanza(s.id);
                setNuova(false);
                setConfermaElimina(false);
              }}
            >
              {s.nome.trim() || "Senza nome"}
            </button>
          ))}
          <button type="button" className="tab" onClick={() => setNuova(true)}>
            + Aggiungi stanza
          </button>
        </div>
      )}

      <div className="riga-lato" style={{ marginBottom: "1rem" }}>
        <button type="button" className="piccolo" onClick={() => setEditor(true)}>
          ✏️ Apri editor pianta
        </button>
        <button type="button" className="secondary piccolo" onClick={annulla} disabled={conteggi.u === 0} title="Annulla (Ctrl+Z)">
          ↶ Annulla
        </button>
        <button type="button" className="secondary piccolo" onClick={ripeti} disabled={conteggi.r === 0} title="Ripeti (Ctrl+Maiusc+Z)">
          ↷ Ripeti
        </button>
      </div>

      <div className="tabs" style={{ marginBottom: "1rem" }} aria-label="Unità di misura">
        {(["mm", "cm", "m"] as Unita[]).map((u) => (
          <button key={u} type="button" className={unita === u ? "tab attiva" : "tab"} onClick={() => scegliUnita(u)}>
            {u}
          </button>
        ))}
      </div>

      {msg && <p className="error" style={{ marginBottom: "1rem" }}>{msg}</p>}

      {mostraCattura ? (
        <Cattura
          key={prog.stanze.length}
          nomeIniziale=""
          onForma={nuovaForma}
          onAnnulla={() => { setNuova(false); setAttacca(null); setEditor(true); }}
        />
      ) : (
        corrente && (
          <>
            <EditorStanza s={corrente} prog={prog} onChange={aggiornaStanza} onProg={applica} onInizio={rompiGruppo} />
            <div style={{ marginTop: "1rem" }} className="stack">
              {!confermaElimina ? (
                <button type="button" className="secondary" onClick={() => setConfermaElimina(true)}>
                  Elimina questa stanza
                </button>
              ) : (
                <div className="riga-lato">
                  <span style={{ flex: 1 }} className="small">Eliminare «{corrente.nome.trim() || "Senza nome"}»? Non si può annullare.</span>
                  <button type="button" className="piccolo" onClick={elimina}>Sì, elimina</button>
                  <button type="button" className="secondary piccolo" onClick={() => setConfermaElimina(false)}>No</button>
                </div>
              )}
            </div>
          </>
        )
      )}

      {riepilogoJsx}

      {salvataggioJsx}
        </>
      )}
    </>
  );
}
