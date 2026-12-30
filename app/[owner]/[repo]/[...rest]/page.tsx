import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cityPath } from "../../../../lib/source.ts";

// Nobody stays on this page, unless the address leads nowhere.
export const metadata: Metadata = { title: "No such street" };

/** The pages that GitHub has below a repo. */
const GITHUB_PAGES = /^(tree|blob|blame|raw|edit|commits?|issues|pulls?|discussions|actions|projects|wiki|releases|tags|branches|security|pulse|graphs|network|activity|stargazers|forks|labels|milestones)$/;

/**
 * Our addresses mirror GitHub's, so in any link to GitHub you can replace "github.com" by this site. A link to a branch,
 * a folder or a file goes to its place in the city, and one to an issue or another page goes to the city itself.
 */
export default async function Page({ params }: { params: Promise<{ owner: string; repo: string; rest: string[] }> }) {
  const { owner, repo, rest } = await params;
  if (!GITHUB_PAGES.test(rest[0])) notFound();
  let page: string;
  try {
    page = cityPath(`https://github.com/${[owner, repo, ...rest].join("/")}`);
  } catch {
    notFound();
  }
  redirect(page);
}
