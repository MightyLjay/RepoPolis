import type { Metadata } from "next";
import { FolderPage } from "../../components/folder-page.tsx";

export const metadata: Metadata = { title: "Your folder" };

export default function Page() {
  return <FolderPage />;
}
