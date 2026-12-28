"use client";

import { useEffect, useRef } from "react";

/** Asks once per picked folder before any of it goes to the AI. */
export function Permission({ folder, onChoice }: { folder: string; onChoice: (allowed: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    // The browser picks the first button. Choose the safe one, so a stray Enter never sends code.
    no.current?.focus();
  }, []);
  return (
    // Closing the window with Escape counts as no.
    <dialog ref={dialog} className="permission" aria-labelledby="permission-title" onCancel={(e) => { e.preventDefault(); onChoice(false); }}>
      <h2 id="permission-title">Send parts of &ldquo;{folder}&rdquo; to Google?</h2>
      <p>So far this folder never left your computer. The AI that explains code is Google&apos;s Gemini, so it has to see some of it.</p>
      <ul>
        <li><strong>What is sent:</strong> file and function names, the readme, the first sentence of files, and the text of a file you want explained, or of up to 6 files that fit your question.</li>
        <li><strong>What is never sent:</strong> files that hold secrets, such as .env. Passwords and keys inside other files are taken out when we recognize them, but we can miss one.</li>
        <li><strong>What Google may do with it:</strong> on the free plan, use it to improve its products, and people may read it.</li>
      </ul>
      <p>Say no if this is work code or anything private. You&apos;ll still get answers, made from the names on the map.</p>
      <div className="panel-actions">
        <button type="button" onClick={() => onChoice(true)}>Send and use AI</button>
        <button type="button" ref={no} className="primary" onClick={() => onChoice(false)}>Keep it on my computer</button>
      </div>
    </dialog>
  );
}
