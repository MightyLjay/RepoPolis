# Putting RepoPolis online

Everything here fits in free plans. Only step 1 is required. Without steps 2 and 3, questions are answered from the map alone and tour links are longer.

## 1. Vercel: the website

1. Sign in at https://vercel.com with your GitHub account.
2. Choose **Add New > Project** and import this repo. The suggested settings are right.
3. Press **Deploy**.

After that, every push to `main` updates the site.

## 2. Gemini: names, explanations and answers

1. Make a key at https://aistudio.google.com/apikey.
2. In Vercel, open **Settings > Environment Variables** and add `GOOGLE_GENERATIVE_AI_API_KEY`.
3. Redeploy, because Vercel only reads new settings when it builds.

The key stays on the server. Visitors can't see it, and each one can ask at most 15 things a minute and 150 a day. Opening an answer that's already saved doesn't count, so a whole class can look at the same city. When the free limit runs out, the site says so and answers from the map.

## 3. Supabase: remember results

1. Make a project at https://supabase.com.
2. Open the **SQL Editor**, paste [`supabase/schema.sql`](../supabase/schema.sql) and run it.
3. Copy the project's address from the **Connect** button at the top, and a secret key (it starts with `sb_secret_`) from **Project Settings > API Keys**. An old `service_role` key works too, but Supabase stops those in early 2027.
4. Add them in Vercel as `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, then redeploy.

The secret key can read and change everything in that project, so it belongs in Vercel's settings and `.env.local` only, never in the code. Supabase pauses free projects that nobody uses for a week. The site keeps working when that happens, and tour links made while it's paused are simply longer. Maps older than 30 days are removed by themselves, because they take the most room and can always be made again.

**GitHub token:** you don't need one. If you add `GITHUB_TOKEN` anyway, make one that can only read public repos. The site uses it for every repo a visitor asks for.

## 4. Check it

- Open `/pallets/flask` and ask "How does logging in work?".
- Press **Copy tour link** and open the link in a private window.
- Paste a city link in a chat app. A picture of the city should appear.
- Press **Share**, copy the badge, and paste it at the top of this repo's README.

## On your own computer

Copy `.env.example` to `.env.local`, fill in the same settings and restart `npm run dev`. Git ignores `.env.local`.
