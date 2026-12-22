import type { Metadata } from "next";
import { RepoPage } from "../../../components/repo-page.tsx";

// The address mirrors GitHub's: github.com/pallets/flask becomes /pallets/flask.
interface Props {
  params: Promise<{ owner: string; repo: string }>;
  searchParams: Promise<{ ref?: string | string[]; tour?: string | string[] }>;
}

const text = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { owner, repo } = await params;
  const title = `${decodeURIComponent(owner)}/${decodeURIComponent(repo)}`;
  const description = `Explore ${title} as a 3D city: every file is a building, every import a road.`;
  const ref = text((await searchParams).ref);
  const picture = `/picture/${owner}/${repo}${/^[0-9a-f]{40}$/.test(ref) ? `?ref=${ref}` : ""}`;
  return {
    title,
    description,
    // What chat apps and social sites show when someone shares the link.
    openGraph: { title: `${title} as a city`, description, siteName: "RepoPolis", type: "website", images: [{ url: picture, width: 1200, height: 630, alt: `The city of ${title} at night` }] },
    twitter: { card: "summary_large_image" },
  };
}

export default async function Page({ params, searchParams }: Props) {
  const { owner, repo } = await params;
  const { ref, tour } = await searchParams;
  return <RepoPage owner={decodeURIComponent(owner)} name={decodeURIComponent(repo)} branch={text(ref)} tour={text(tour)} />;
}
