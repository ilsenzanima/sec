"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/login/actions";

// Voci del menu: qui aggiungeremo i futuri strumenti di calcolo
const links = [
  { href: "/", label: "Home" },
  { href: "/parete", label: "Parete" },
  { href: "/controparete", label: "Controparete" },
  { href: "/controsoffitto", label: "Controsoffitto" },
  { href: "/lastre", label: "Lastre" },
  { href: "/viti-struttura", label: "Viti e struttura" },
];

export default function Sidebar({ email }: { email: string }) {
  const pathname = usePathname();

  return (
    <aside className="sidebar">
      <div className="brand">Strumenti di calcolo</div>
      <nav>
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={pathname === l.href ? "active" : ""}
          >
            {l.label}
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
  );
}
