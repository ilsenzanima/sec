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

        {error && <p className="error">Email o password non corrette.</p>}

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
      </form>
    </main>
  );
}
