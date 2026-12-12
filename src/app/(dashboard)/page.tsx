import Link from "next/link";

const tools = [
  {
    href: "/progetti",
    title: "Progetti",
    icona: <path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />,
    text: "Raccogli in un progetto (es. Casa Rossi) i rilievi delle stanze e i calcoli di cartongesso.",
    pronto: true,
  },
  {
    href: "/lastre",
    title: "Lastre",
    icona: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M4 9h16M4 15h16M12 3v18" /></>,
    text: "Calcola quante lastre servono per pareti e controsoffitti.",
    pronto: true,
  },
  {
    href: "/viti-struttura",
    title: "Viti e struttura",
    icona: <><circle cx="12" cy="6" r="3" /><path d="M12 9v12M9 13l6 1.5M9 17l6 1.5" /></>,
    text: "Calcola viti, montanti e guide della struttura.",
  },
  {
    href: "/mappatura-stanza",
    title: "Mappatura stanza",
    icona: <><path d="M3 8V3h5M21 8V3h-5M3 16v5h5M21 16v5h-5" /><rect x="8" y="8" width="8" height="8" rx="1" /></>,
    text: "Misura la stanza con la fotocamera, disegna la piantina e scaricala in PDF.",
    pronto: true,
  },
];

export default function HomePage() {
  return (
    <>
      <h1>Dashboard</h1>
      <p className="muted intro">Scegli uno strumento di calcolo.</p>
      <div className="onda" aria-hidden="true" />
      <div className="grid">
        {tools.map((t) => (
          <Link key={t.href} href={t.href} className="card tool">
            <div className="tool-testa">
              <span className="tool-icona">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {t.icona}
                </svg>
              </span>
              <h2>{t.title}</h2>
            </div>
            <p className="muted">{t.text}</p>
            {!("pronto" in t) && <span className="badge">In arrivo</span>}
          </Link>
        ))}
      </div>
    </>
  );
}
