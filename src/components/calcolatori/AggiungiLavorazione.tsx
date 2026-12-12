"use client";

import { useState } from "react";
import { salvaCalcolo, type TipoCalcolo } from "@/lib/progetti";

type Voce = { nome: string; quantita: number; unita: string };

// Aggiunge il calcolo mostrato alle lavorazioni di una planimetria.
// Il riferimento (planimetria, stanza, muro) viaggia dentro `input`, quindi non serve nessuna migrazione.
export default function AggiungiLavorazione({
  tipo,
  progettoId,
  input,
  voci,
  riepilogo,
  riferimento,
  onAggiunta,
}: {
  tipo: TipoCalcolo;
  progettoId: string;
  input: unknown;
  voci: Voce[];
  riepilogo: string;
  riferimento: Record<string, unknown>;
  onAggiunta: () => void;
}) {
  const [nome, setNome] = useState("");
  const [salvo, setSalvo] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  async function aggiungi() {
    setSalvo(true);
    setErrore(null);
    try {
      await salvaCalcolo(
        progettoId,
        tipo,
        nome.trim() || riepilogo,
        { parametri: input, riferimento },
        { riepilogo, voci: voci.map((v) => ({ nome: v.nome, quantita: v.quantita, unita: v.unita })) },
      );
      onAggiunta();
    } catch (e) {
      setErrore((e as Error).message);
      setSalvo(false);
    }
  }

  return (
    <div className="stack" style={{ marginTop: "1rem" }}>
      {errore && <p className="error">{errore}</p>}
      <label>
        Nome della lavorazione (facoltativo)
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder={riepilogo} />
      </label>
      <button type="button" onClick={aggiungi} disabled={salvo}>
        {salvo ? "Aggiungo…" : "Aggiungi alle lavorazioni"}
      </button>
    </div>
  );
}
