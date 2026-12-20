# Tebak Asal Daerah

A mobile web game in Indonesian. It asks 7 to 15 everyday questions about slang, food and habits, never geography, then says one guess: "Kamu dari [Daerah]." Neighbouring regions it often mixes up share an area (Jateng & DIY, Jawa Timur); then the stamp names the area and adds "kayaknya [Kota]", and a miss inside that area counts as "Nyaris!".

It runs fully in the browser. A Bayesian engine starts from a flattened population prior over 21 regions, picks each next question by expected information gain, and stops once one region reaches 88% after at least 7 answers.

## Run

```sh
pnpm install
pnpm dev          # add ?debug=1 for live posteriors and per-question gain
pnpm build
pnpm run deploy   # Cloudflare Workers static assets, needs wrangler login or CLOUDFLARE_API_TOKEN
```

## Analytics

OneDollarStats counts page views by domain, so add the deployed domain in its dashboard.

PostHog records every answer so the weights can be recalibrated from real players. The public project key lives in `.env.production` (US cloud; set `VITE_POSTHOG_HOST` for another). Without a key PostHog never loads. Events, all tied by `game_id`:

- `question_answered`: `question_id`, `option_id`, `position`, `top_region`, `top_p`
- `game_revealed`: `guess`, `confidence`, `questions`, `stop_reason`
- `game_verdict`: `verdict`, `guess`, `actual` (`lainnya` when the player picked "Daerah lain"), `actual_other` (the place they then typed), `same_area` (a miss inside the guessed area), `actual_rank`, and `answers` as a question → option map

## Tune

- `src/game/regions.ts`: regions, population weights, map points.
- `src/game/questions.ts`: the question bank and its per-region weights. `OUTSIDER_SHARE` blends every region with the national average.
- `src/game/engine.ts`: prior, update, question choice, stopping rule (`CONFIG`).
- `npx tsx scripts/simulate.ts --n=2000 --seed=1` simulates players per region and prints accuracy, question count and the main confusions.
