"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { openFolder, type OpenFolder } from "../lib/source.ts";
import { Explorer } from "./explorer.tsx";

export function FolderPage() {
  const [folder, setFolder] = useState<OpenFolder | null | undefined>(undefined);
  useEffect(() => setFolder(openFolder()), []);

  if (folder) return <Explorer map={folder.map} source={folder.source} />;
  if (folder === undefined) return null;
  return (
    <main className="waiting">
      <div className="road-sign">
        <h1>No folder open</h1>
        <p>Your files are never uploaded, so RepoAtlas forgets them when the page reloads. Pick the folder again to see its city.</p>
      </div>
      <div className="waiting-actions">
        <Link href="/" className="button primary">Pick a folder</Link>
      </div>
    </main>
  );
}
