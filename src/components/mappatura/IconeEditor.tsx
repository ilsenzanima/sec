// Icone a linea dell'editor: un solo stile (24×24, tratto 1.75, colore del testo), niente emoji.
import type { ReactElement } from "react";

const P: Record<string, ReactElement> = {
  modifica: <path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3zM14 8l3 3" />,
  blocca: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  sblocca: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.5-2" /></>,
  misure: <><rect x="2.5" y="8" width="19" height="8" rx="1.5" /><path d="M7 8v3M11 8v4M15 8v3M19 8v2" /></>,
  porta: <><path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M4 21h16" /><circle cx="14.5" cy="12.5" r=".6" fill="currentColor" /></>,
  duplica: <><rect x="8.5" y="8.5" width="12" height="12" rx="2" /><path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" /></>,
  elimina: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 1.8h6a2 2 0 0 0 2-1.8L18 7M9 7V4.5h6V7" />,
  altro: <><circle cx="5.5" cy="12" r="1.4" fill="currentColor" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /><circle cx="18.5" cy="12" r="1.4" fill="currentColor" /></>,
  traccia: <path d="M3 21l3.5-1L19 7.5a2.1 2.1 0 0 0-3-3L3.5 17 3 21zM13 6.5l3 3M12 21h9" />,
  punto: <path d="M12 3l8 9-8 9-8-9 8-9z" />,
  camera: <><path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.3" /></>,
  stanza: <path d="M4 4h16v16H4zM4 12h6M14 12h6M12 4v5M12 15v5" strokeDasharray="0" />,
  angolo: <><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>,
  muretto: <path d="M3 17L21 7M3 17l2-3.5M21 7l-2 3.5" />,
  chiudi: <path d="M6 6l12 12M18 6L6 18" />,
  ok: <path d="M5 12.5l4.5 4.5L19 7" />,
};

export default function Ico({ n, size = 22 }: { n: string; size?: number }) {
  return (
    <svg className="ed-ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {P[n] ?? P.punto}
    </svg>
  );
}
