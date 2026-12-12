"use client";

import { useState } from "react";

// Finestra «Crea progetto»: nome e annotazioni facoltative
export default function ModaleProgetto({
  occupato,
  onCrea,
  onChiudi,
}: {
  occupato: boolean;
  onCrea: (nome: string, note: string) => void;
  onChiudi: () => void;
}) {
  const [nome, setNome] = useState("");
  const [note, setNote] = useState("");
  return (
    <div className="modale-velo" onPointerDown={(e) => e.target === e.currentTarget && onChiudi()}>
      <form
        className="card stack modale-scheda"
        role="dialog"
        aria-label="Crea progetto"
        onSubmit={(e) => {
          e.preventDefault();
          onCrea(nome.trim() || "Nuovo progetto", note);
        }}
      >
        <h2>Crea progetto</h2>
        <label>
          Nome del progetto
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="es. Casa Rossi" autoFocus />
        </label>
        <label>
          Annotazioni (facoltative)
          <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="es. indirizzo, referente, note del cantiere" />
        </label>
        <div className="riga-lato">
          <button type="submit" disabled={occupato}>Crea progetto</button>
          <button type="button" className="secondary" onClick={onChiudi}>Annulla</button>
        </div>
      </form>
    </div>
  );
}
