"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/login/actions";

// Icone semplici (SVG) per la barra in basso
const icone = {
  home: <path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  progetti: <path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />,
  lastre: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M4 9h16M4 15h16M12 3v18" />
    </>
  ),
  viti: (
    <>
      <circle cx="12" cy="6" r="3" />
      <path d="M12 9v12M9 13l6 1.5M9 17l6 1.5" />
    </>
  ),
  stanza: (
    <>
      <path d="M3 8V3h5M21 8V3h-5M3 16v5h5M21 16v5h-5" />
      <rect x="8" y="8" width="8" height="8" rx="1" />
    </>
  ),
  app: (
    <>
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M12 8v6m0 0-2.5-2.5M12 14l2.5-2.5" />
    </>
  ),
  esci: <path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9" />,
};

type Icona = keyof typeof icone;

// Voci del menu: qui aggiungeremo i futuri strumenti di calcolo
const links: { href: string; label: string; titolo: string; icona: Icona; centro?: boolean }[] = [
  { href: "/", label: "Home", titolo: "Strumenti di calcolo", icona: "home" },
  { href: "/progetti", label: "Progetti", titolo: "Progetti", icona: "progetti" },
  { href: "/lastre", label: "Lastre", titolo: "Lastre", icona: "lastre" },
  { href: "/mappatura-stanza", label: "Stanza", titolo: "Mappatura stanza", icona: "stanza", centro: true },
  { href: "/viti-struttura", label: "Struttura", titolo: "Viti e struttura", icona: "viti" },
  { href: "/scarica-app", label: "App", titolo: "Scarica app", icona: "app" },
];

function Svg({ nome }: { nome: Icona }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icone[nome]}
    </svg>
  );
}

export default function Sidebar({ email }: { email: string }) {
  const pathname = usePathname();
  const corrente = links.find((l) => l.href === pathname || (l.href !== "/" && pathname.startsWith(l.href + "/")));

  return (
    <>
      {/* Intestazione compatta (solo telefono) */}
      <header className="topbar">
        <span className="topbar-titolo">{corrente?.titolo ?? "Strumenti di calcolo"}</span>
        <form action={logout}>
          <button type="submit" className="icon-btn" aria-label={`Esci (${email})`} title={`Esci (${email})`}>
            <Svg nome="esci" />
          </button>
        </form>
      </header>

      {/* Barra in basso su telefono, menu laterale su schermi larghi */}
      <aside className="sidebar">
        <div className="brand">Strumenti di calcolo</div>
        <nav>
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={[(pathname === l.href || (l.href !== "/" && pathname.startsWith(l.href + "/"))) ? "active" : "", l.centro ? "centro" : ""].join(" ").trim()}
              aria-current={pathname === l.href || (l.href !== "/" && pathname.startsWith(l.href + "/")) ? "page" : undefined}
            >
              <span className="nav-icona">
                <Svg nome={l.icona} />
              </span>
              <span className="nav-label">{l.label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="muted small">{email}</span>
          <form action={logout}>
            <button type="submit" className="secondary">
              Esci
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
