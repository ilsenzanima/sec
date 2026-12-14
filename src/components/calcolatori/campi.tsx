"use client";

import type { ReactNode } from "react";
import type { Voce } from "@/lib/calcoli";

/** Converte un testo (anche con la virgola) in numero; testo vuoto = NaN. */
export const aNumero = (t: string) => (t.trim() === "" ? NaN : Number(t.trim().replace(",", ".")));
/** Testo vuoto = null (valore automatico). */
export const aNumeroOpz = (t: string): number | null => (t.trim() === "" ? null : aNumero(t));
export const aTesto = (v: number) => String(v).replace(".", ",");
export const fmt = (n: number) => n.toLocaleString("it-IT", { maximumFractionDigits: 2 });

export function Campo({
  etichetta,
  unita,
  aiuto,
  valore,
  onChange,
  segnaposto,
}: {
  etichetta: string;
  unita?: string;
  aiuto?: ReactNode;
  valore: string;
  onChange: (v: string) => void;
  segnaposto?: string;
}) {
  return (
    <label>
      {etichetta}
      {unita ? ` (${unita})` : ""}
      <input
        inputMode="decimal"
        value={valore}
        placeholder={segnaposto}
        onChange={(e) => onChange(e.target.value)}
      />
      {aiuto && <span className="muted small hint">{aiuto}</span>}
    </label>
  );
}

export function Selettore<T extends string>({
  etichetta,
  valore,
  opzioni,
  onChange,
  aiuto,
}: {
  etichetta: string;
  valore: T;
  opzioni: { valore: T; testo: string }[];
  onChange: (v: T) => void;
  aiuto?: ReactNode;
}) {
  return (
    <label>
      {etichetta}
      <select value={valore} onChange={(e) => onChange(e.target.value as T)}>
        {opzioni.map((o) => (
          <option key={o.valore} value={o.valore}>
            {o.testo}
          </option>
        ))}
      </select>
      {aiuto && <span className="muted small hint">{aiuto}</span>}
    </label>
  );
}

export function Spunta({
  etichetta,
  valore,
  onChange,
  aiuto,
}: {
  etichetta: string;
  valore: boolean;
  onChange: (v: boolean) => void;
  aiuto?: ReactNode;
}) {
  return (
    <label className="spunta">
      <span>
        <input type="checkbox" checked={valore} onChange={(e) => onChange(e.target.checked)} /> {etichetta}
      </span>
      {aiuto && <span className="muted small hint">{aiuto}</span>}
    </label>
  );
}

export function TabellaVoci({ voci }: { voci: Voce[] }) {
  return (
    <div className="tabella-scroll">
      <table className="risultati">
        <thead>
          <tr>
            <th>Materiale</th>
            <th>Quantità</th>
            <th>Da ordinare</th>
            <th>Dettaglio</th>
          </tr>
        </thead>
        <tbody>
          {voci.map((v) => (
            <tr key={v.id}>
              <td>
                {v.nome} {v.stima && <span className="badge">stima</span>}
                {v.codice && <span className="muted small"> · {v.codice}</span>}
              </td>
              <td className="nowrap">
                {fmt(v.quantita)} {v.unita}
              </td>
              <td className="nowrap">{v.confezione ? `${v.confezione.numero} x ${v.confezione.descrizione}` : "-"}</td>
              <td className="muted small">{v.dettaglio ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Avvisi({ avvisi }: { avvisi: string[] }) {
  if (avvisi.length === 0) return null;
  return (
    <ul className="avvisi">
      {avvisi.map((a) => (
        <li key={a}>{a}</li>
      ))}
    </ul>
  );
}
