// The readme that a toolkit puts in every new project: "This project was bootstrapped with Create React App." It says how
// to start the toolkit, and nothing about the project. Many projects still have it as it came.

/** How its first sentence or a heading goes, and which other headings are in it. With one more heading, somebody wrote in it. */
const STARTERS: [toolkit: string, start: RegExp, headings: RegExp][] = [
  ["Tauri", /^This template should help get you started developing with Tauri\b/, /^recommended ide setup$/],
  ["Vite", /^This template (provides a minimal setup to get React working in Vite|should help (you )?get (you )?started developing with .{1,60} in Vite)\b/,
    /^(react compiler|expanding the (es|ox)lint configuration|recommended (ide|browser) setup|need an official svelte framework|technical considerations|why .*|type support for .*|customize configuration|project setup|compile .*|type-check.*|run (headed component|unit|end-to-end) tests.*|lint with .*)$/],
  ["WXT", /^This template should help get you started developing with .{1,60} in WXT\b/, /^$/],
  ["Create React App", /^This project was bootstrapped with \W*Create React App\b/, /^(available scripts|(npm|yarn)( run)? \w+( fails to minify)?|code splitting|analyzing the bundle size|making a progressive web app|advanced configuration|deployment)$/],
  ["Next.js", /^This is a \W*Next\.js\W.{0,80} project bootstrapped with\b/, /^deploy on vercel$/],
  ["Expo", /^This is an \W*Expo\W.{0,80} project created with\b/, /^(get started|get a fresh project|other setup steps|join the community)$/],
  ["React Native", /^This is a new \W*React Native\W.{0,80} project, bootstrapped\b/, /^(step \d: .*|for (android|ios)|android|ios|using .*|or using yarn|or start the .*|congratulations.*|now what|troubleshooting|modifying your app)$/],
  ["Angular", /^This project was generated (with|using) \W*Angular CLI\b/, /^(development server|code scaffolding|build|building|running (unit|end-to-end) tests|further help|additional resources)$/],
  ["Flutter", /^(A new Flutter (project|application)\.?$|This project is a starting point for a Flutter application\b)/, /^$/],
  ["Laravel", /^Laravel is a web application framework with expressive, elegant syntax\b/, /^(about laravel|learning laravel|laravel sponsors|premium partners|agentic development|contributing|code of conduct|security vulnerabilities)$/],
  ["Nuxt", /^Look at the \W*nuxt\b.{0,120} documentation\b/i, /^(setup|production|development server)$/],
  ["NestJS", /^\W*Nest\b.{0,80} framework TypeScript starter repository\b/, /^(description|(project )?setup|installation|compile and run the project|running the app|test|run tests|deployment|observability|resources|support|stay in touch)$/],
  ["create-t3-app", /^This is (a \W*T3 Stack\W.{0,60} project bootstrapped with|an app bootstrapped according to the \W*init\.tips)\b/, /^(why are there .*|what.s next.*|how do i deploy this|vercel|docker|useful resources)$/],
  ["CodeIgniter", /^CodeIgniter is (an Application Development Framework|a PHP full-stack web framework)\b/, /^(what is codeigniter|installation( & updates)?|setup|important change with index\.php|repository management|server requirements|release information|changelog and new features|resources|acknowledgement|contributing|documentation)$/],
  ["Ruby on Rails", /^This README would normally document whatever steps\b/, /^$/],
  ["Docusaurus", /^This website is built using \W*Docusaurus\b/, /^(installation|local development|build|deployment)$/],
  ["Strapi", /^Strapi comes with a full featured\b/, /^(develop|start|build|deployment|community)$/],
  ["SvelteKit", /^Everything you need to build a Svelte project\b/, /^(creating a project|developing|building)$/],
  ["Astro", /^Astro Starter Kit\b/, /^(project structure|commands|want to learn more|credit)$/],
  ["Remix", /^Welcome to Remix\W*$/, /^(development|deployment|diy|styling)$/],
  ["React Router", /^Welcome to React Router\W*$/, /^(features|installation|development|building for production|deployment|docker deployment|diy deployment|styling)$/],
  ["Lovable", /^Welcome to your Lovable project\b/, /^(project info|build with lovable|development|built with|how can i (edit this code|deploy this project)|what technologies are used for this project|(can i connect|i want to use) a custom domain.*)$/],
  ["Google AI Studio", /^Run and deploy your AI Studio app\b/, /^run locally$/],
  ["Vue CLI", /^Compiles and hot-reloads for development$/, /^(project setup|compiles and .*|lints and fixes files|run your (unit|end-to-end) tests|customize configuration)$/],
];
const IN_MANY = /^(getting started|learn more|license|readme)$/;
/** The longest of them has 142 lines. */
const MOST_LINES = 160;
const FURTHEST = 20_000;

/** True in the toolkit's own project, such as laravel/laravel. There, what it puts in every new project is about the project. */
export function isItsOwn(toolkit: string, { name, owner = "" }: { name: string; owner?: string }): boolean {
  const its = toolkit.toLowerCase().replace(/[^a-z]/g, "");
  return name.toLowerCase() === its || owner.toLowerCase().startsWith(its) || /^(bcit-ci|codeigniter4|nestjs|expo|vercel|withastro)$/i.test(owner);
}

/** "Vite" for the readme that Vite puts in a new project, when nobody wrote anything in it that we can see. */
export function starterOf(readme: string, repo: { name: string; owner?: string }): string | undefined {
  if (readme.length > FURTHEST) return undefined;
  const lines = readme.split(/\r?\n/).map((l) => l.trim());
  if (lines.length > MOST_LINES) return undefined;
  const headings: string[] = [];
  let first = "", title = "", inCode = false;
  for (const [i, line] of lines.entries()) {
    if (/^(```|~~~)/.test(line)) inCode = !inCode;
    const isUnderlined = /^([#*=~-])\1{2,}$/.test(lines[i + 1] ?? "") && /^[\p{L}\p{N}]/u.test(line);
    if (inCode || !/\p{L}/u.test(line)) continue;
    const heading = /^(#{1,6}|=+) *(?=\S)/.exec(line);
    if (heading || isUnderlined) {
      const said = line.slice(heading?.[0].length ?? 0).replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "").replace(/^[^\p{L}\p{N}]+|[\s#:?!.]+$/gu, "");
      if (!headings.length && !title && !first && heading?.[1].length === 1) title = said; // its author can have changed that
      else headings.push(said);
    } else if (!first && !/^(<|!?\[!\[|!\[|\[[^\]]+\]:)/.test(line)) first = line; // a logo and badges can stand above it
  }
  const starter = STARTERS.find(([, start]) => start.test(first) || start.test(title) || headings.some((h) => start.test(h)));
  if (!starter) return undefined;
  const [toolkit, start, known] = starter;
  if (isItsOwn(toolkit, repo)) return undefined;
  // GitHub puts "# hospital-admin" in a readme by itself.
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), isItsName = (h: string) => !!plain(h) && plain(repo.name).startsWith(plain(h));
  return headings.every((h) => isItsName(h) || [known, IN_MANY, start].some((fits) => fits.test(h) || fits.test(h.toLowerCase()))) ? toolkit : undefined;
}
