import { Link } from "../lib/router";

export function NotFound() {
  return (
    <section className="card">
      <h2>Page not found</h2>
      <p className="muted">That address doesn&apos;t exist.</p>
      <Link to="/">Back to licences</Link>
    </section>
  );
}
