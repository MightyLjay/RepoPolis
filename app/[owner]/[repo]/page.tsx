import type { Metadata } from "next";
import { RepoPage } from "../../../components/repo-page.tsx";

// The address mirrors GitHub's: github.com/pallets/flask becomes /pallets/flask.
interface Props {
  params: Promise<{ owner: string; repo: string }>;
  searchParams: Promise<{ ref?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { owner, repo } = await params;
  const title = `${decodeURIComponent(owner)}/${decodeURIComponent(repo)}`;
  return { title, description: `Explore ${title} as a 3D city: every file is a building, every import a road.` };
}

export default async function Page({ params, searchParams }: Props) {
  const { owner, repo } = await params;
  const { ref } = await searchParams;
  return <RepoPage owner={decodeURIComponent(owner)} name={decodeURIComponent(repo)} branch={typeof ref === "string" ? ref : ""} />;
}
