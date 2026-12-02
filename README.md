# Strumenti di calcolo

Piattaforma separata dal magazzino per calcolare lastre, viti e struttura (cartongesso).
Stack: Next.js (App Router, TypeScript) + Supabase (login) + Vercel (deploy).

Per ora c'è solo la base: login con email e password e una dashboard con i segnaposto dei futuri calcoli.
**Non c'è la registrazione**: gli utenti si creano a mano da Supabase.

## Avvio in locale

1. Installa [Node.js](https://nodejs.org) 20 o superiore.
2. Installa le dipendenze:
   ```bash
   npm install
   ```
3. Copia il file delle variabili e compilalo:
   ```bash
   cp .env.example .env.local
   ```
   Poi inserisci in `.env.local` l'URL e la anon key del tuo progetto Supabase
   (Supabase > Project Settings > API).
4. Crea un utente: Supabase > Authentication > Users > **Add user** (email e password,
   spunta "Auto Confirm User").
5. Avvia il progetto:
   ```bash
   npm run dev
   ```
6. Apri http://localhost:3000 e accedi con l'utente creato.

## Variabili d'ambiente

| Nome | Dove trovarla |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase > Project Settings > API > Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase > Project Settings > API > anon / publishable key |

In locale vanno in `.env.local`; su Vercel in Project > Settings > Environment Variables.

## Struttura

- `src/middleware.ts`: protegge le pagine e rimanda al login se non sei autenticato
- `src/app/login`: pagina di login e azioni di login/logout
- `src/app/(dashboard)`: pagine protette (home, Lastre, Viti e struttura)
- `src/app/(dashboard)/parete`, `controparete`, `controsoffitto`: i tre strumenti di calcolo
- `src/components/calcolatori`: i moduli (UI) dei calcolatori e `Disegni.tsx` (disegni SVG con quote, generati dai dati del calcolo)
- `src/lib/calcoli`: logica di calcolo in funzioni pure, senza UI, riutilizzabile in futuro da una API per il magazzino
  - `parete.ts`, `controsoffitto.ts`: i calcoli; `comuni.ts`: finiture, viti, arrotondamenti
  - `dati.ts`: tabelle tecniche (altezze massime, interassi, pendini) da manuali tecnici di posa
  - `catalogo.ts`: elenco lastre (per ora predefinite, poi dal magazzino)
- Test dei calcoli: `npm test`
- `src/lib/supabase`: client Supabase per browser e server
