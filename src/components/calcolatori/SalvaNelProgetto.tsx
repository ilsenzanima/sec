"use client";

import { useEffect, useState } from "react";
import { elencaContenitori, salvaCalcolo, type TipoCalcolo } from "@/lib/progetti";

type Voce = { nome: string; quantita: number; unita: string };

// Salva il calcolo mostrato dentro un progetto (parametri usati + distinta materiali)
export default function SalvaNelProgetto({
  tipo,
  progettoId,
  input,
  voci,
  riepilogo,
}: {
  tipo: TipoCalcolo;
  progettoId?: string;
  input: unknown;
  voci: Voce[];
  riepilogo: string;
}) {
  const [progetti, setProgetti] = useState<{ id: string; nome: string }[]>([]);
  const [scelto, setScelto] = useState(progettoId ?? "");
  const [nome, setNome] = useState("");
  const [stato, setStato] = useState<"idle" | "salvo" | "ok">("idle");
  const [errore, setErrore] = useState<string | null>(null);

  useEffect(() => {
    elencaContenitori()
      .then((p) => setProgetti(p.map((x) => ({ id: x.id, nome: x.nome }))))
      .catch((e) => setErrore((e as Error).message));
  }, []);

  async function salva() {
    if (!scelto) return;
    setStato("salvo");
    setErrore(null);
    try {
      await salvaCalcolo(
        scelto,
        tipo,
        nome.trim() || riepilogo,
        input,
        { riepilogo, voci: voci.map((v) => ({ nome: v.nome, quantita: v.quantita, unita: v.unita })) },
      );
      setStato("ok");
    } catch (e) {
      setErrore((e as Error).message);
      setStato("idle");
    }
  }

  return (
    <div className="card stack" style={{ marginTop: "1rem" }}>
      <h2>Salva nel progetto</h2>
      {errore && <p className="error">{errore}</p>}
      {stato === "ok" ? (
        <p style={{ margin: 0 }}>Calcolo salvato. <a href={`/progetti/${scelto}`} style={{ textDecoration: "underline" }}>Apri il progetto</a></p>
      ) : (
        <>
          <label>
            Progetto
            <select value={scelto} onChange={(e) => setScelto(e.target.value)}>
              <option value="">Scegli un progetto…</option>
              {progetti.map((p) => (
                <option key={p.id} value={p.id}>{p.nome}</option>
              ))}
            </select>
          </label>
          <label>
            Nome del calcolo (facoltativo)
            <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder={riepilogo} />
          </label>
          <button type="button" disabled={!scelto || stato === "salvo"} onClick={salva}>Salva</button>
          {progetti.length === 0 && !errore && <p className="muted small" style={{ margin: 0 }}>Non hai ancora progetti: creane uno dalla pagina Progetti.</p>}
        </>
      )}
    </div>
  );
}
