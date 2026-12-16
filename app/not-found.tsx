import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "No such street" };

export default function NotFound() {
  return (
    <main className="waiting">
      <div className="road-sign">
        <h1>No such street</h1>
        <p>To see a project, use its GitHub name as the address, like /pallets/flask.</p>
      </div>
      <div className="waiting-actions">
        <Link href="/" className="button primary">Pick a project</Link>
      </div>
    </main>
  );
}
