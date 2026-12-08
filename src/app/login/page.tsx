import { login } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <main className="login-wrap">
      <form action={login} className="card login-card">
        <h1>Strumenti di calcolo</h1>
        <p className="muted">Accedi per continuare</p>

        {error === "magazzino_negato" ? (
          <p className="error">Accesso con Magazzino annullato.</p>
        ) : error === "magazzino_config" ? (
          <p className="error">Accesso con Magazzino non ancora configurato.</p>
        ) : error === "magazzino" ? (
          <p className="error">Non sono riuscito ad accedere con Magazzino. Riprova.</p>
        ) : error ? (
          <p className="error">Email o password non corrette.</p>
        ) : null}

        <label>
          Email
          <input type="email" name="email" required autoComplete="email" />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            required
            autoComplete="current-password"
          />
        </label>

        <button type="submit">Accedi</button>

        <p className="muted" style={{ textAlign: "center", margin: "12px 0 4px" }}>oppure</p>
        {/* Link normale (non form): parte la route che porta al Magazzino */}
        <a href="/auth/magazzino/start" className="btn-magazzino">
          Accedi con Magazzino
        </a>
      </form>
    </main>
  );
}
