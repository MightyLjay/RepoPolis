"use client";

// Shown when something on a page crashes, instead of an empty screen.
import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="waiting">
      <div className="road-sign" role="alert">
        <h1>Road closed</h1>
        <p>Something on this page broke. Trying again usually helps.</p>
      </div>
      <div className="waiting-actions">
        <button type="button" className="primary" onClick={reset}>Try again</button>
        <Link href="/" className="button">Back to the start</Link>
      </div>
    </main>
  );
}
