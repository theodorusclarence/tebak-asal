# Tebak Asal Daerah

A mobile web game in Indonesian. It asks 8 to 28 everyday questions about slang, food and habits, never geography, then says one guess: "Kamu dari [Daerah]."

**Play it at [tebak-asal.thcl.dev](https://tebak-asal.thcl.dev).**

https://github.com/user-attachments/assets/69519b79-6063-4539-bc5f-1ee204cb0ebe

## What the game saves

No account, no name, no email. The game sends PostHog a random ID for the round and the final guess, and, if you say whether the guess was right, which option you picked for each question and where you're actually from. That's what makes the guesses better over time: `pnpm calibrate` turns those answers into the weights in `src/game/learned.ts`. OneDollarStats counts page views and gets the same events plus each answer as you give it, without the round ID. Everything else stays in your browser, and every event is listed under [Analytics](#analytics).

## How it works

The game runs fully in the browser; a small Worker only answers `/api/stats`. A Bayesian engine starts from a flattened population prior over 38 regions, picks each next question by expected information gain, and stops once one region reaches 95% after at least 8 answers. Newer regions borrow weights from the regions they sound most like (`BASES` in `src/game/questions.ts`) until a question names them.

Some regions go one level down. Once a game settles on Jabodetabek, Surabaya Raya or Makassar & Sulsel (80% or more), it asks up to four of that region's place questions (`src/game/places.ts`), each picked by information gain over its cities, and the reveal names the city when one reaches 70%. Below that it names the region as before.

## Run

```sh
pnpm install
pnpm dev          # add ?debug=1 for live posteriors and per-question gain
pnpm build
pnpm run deploy   # Cloudflare Workers static assets, needs wrangler login or CLOUDFLARE_API_TOKEN
```

`pnpm dev` never loads PostHog. `pnpm build` reads the public project key from `.env.production`, so if you deploy your own copy, replace that key with your own project's or delete the file, or your players' answers land in this game's analytics.

## Analytics

OneDollarStats counts page views by domain, so add the deployed domain in its dashboard. It has no event cap, so it also gets every event below (props as strings, `answers` spread into one prop per question, no `game_id`), plus these, which only it gets because they would fill PostHog's quota:

- `game_started`
- `question_answered`: `question_id`, `option_id`, `position`, `top_region`, `top_p` (the leading region and its probability after the answer)
- `teaser_answered`: `region`, `option_id`, `answer` for the joke question before the reveal
- `reveal_choice`: `choice` on the reveal: `tepat`, `meleset`, `ada_deh`, or `timeout`

PostHog counts finished games and verdicts. The free plan allows 1M events a month, so the game sends only the events below, with automatic click, page and survey tracking turned off; that also means a verdict is the only place answers are stored, which is what `pnpm calibrate` and the stats page read. The public project key lives in `.env.production` (US cloud; set `VITE_POSTHOG_HOST` for another). Without a key PostHog never loads. Events, all tied by `game_id`:

- `game_revealed`: `guess`, `guess_place` (the city the reveal named, or null), `confidence`, `questions`, `stop_reason`
- `game_verdict`: `verdict`, `guess`, `guess_place`, `actual` (`lainnya` when the player picked "Daerah lain"), `actual_place` (a city or town picked inside the guessed region, lowercased), `actual_other` (the place they then typed), `actual_rank`, and `answers` as a question → option map
- `stats_opened`: `from` (`start`, `result`, or `link` when `/statistik` was the first page loaded). The `stats_*` events carry a null `game_id` when no game was played yet
- `stats_shared`: `card` (the card's anchor, such as `martabak`) and `method` (`share` sheet or `copy` link)
- `stats_regions_opened`: `card`, when a player opens its "Lihat per daerah" list
- `stats_play_clicked`: "Coba tebak" at the end of the stats page
- `stats_spoiler_choice`: `choice` on the spoiler warning that "Lihat statistik" on the start screen shows before a first game: `play`, `view`, or `close`

The result page's "Pemain lain aku tebak dari mana" reads guess counts from `/api/stats` (`worker/index.ts`), which works like ISR: it answers at once from Cloudflare's cache, or from the snapshot in `src/game/stats.ts` before anything is cached, and when the cached counts are over an hour old it regenerates them after responding. It needs a PostHog personal API key with query:read, set as the Worker secret `POSTHOG_PERSONAL_API_KEY` (Cloudflare dashboard → Workers → tebak-asal-daerah → Settings → Variables and Secrets). PostHog stopped getting events when its quota ran out, so games since `STONKS_SINCE` come from OneDollarStats' API instead and are added on top, which needs its API key as the Worker secret `ONEDOLLARSTATS_API_KEY`; PostHog's counts stop at that time so no game counts twice. The page also starts from that snapshot, which is all it shows in `pnpm dev`.

### Dashboard

https://tebak-asal-dash.thcl.dev charts the OneDollarStats events, behind Cloudflare Access (only the owner's email). The page and its queries are the game Worker's `Dashboard` entrypoint (`worker/dashboard.ts`), which no public URL reaches; the small Worker in `dashboard/` serves the domain and calls it through a service binding, so the OneDollarStats key stays a secret of the game Worker. It copies the PostHog dashboard: games before the switch come from PostHog, later ones from OneDollarStats, and the page adds them up. It asks OneDollarStats at most once per range every 10 minutes (Refresh can ask again after a minute) and PostHog every 6 hours, two queries at a time. Charts are Chart.js, loaded from jsDelivr with a pinned version and integrity hash. Workers Builds deploys only the game Worker; deploy `dashboard/` with `npx wrangler deploy -c dashboard/wrangler.jsonc` when it changes.

## Tune

- `src/game/regions.ts`: regions, population weights, map points, and the towns players typed, which the picker searches and calibrate maps to their region.
- `src/game/questions.ts`: the question bank and its per-region weights. `OUTSIDER_SHARE` blends every region with the national average.
- `src/game/places.ts`: cities inside a region and the place questions that split them.
- `src/game/engine.ts`: prior, update, question choice, stopping rule, place thresholds (`CONFIG`).
- `npx tsx scripts/simulate.ts --n=2000 --seed=1` simulates players per region and prints accuracy, question count, the main confusions, and how often each city gets named.
- `pnpm calibrate` learns from real games: it reads every game's last `game_verdict` from PostHog up to `STONKS_SINCE` (needs `POSTHOG_PERSONAL_API_KEY` with query:read) and every verdict since from OneDollarStats (needs `ONEDOLLARSTATS_API_KEY`; with no round ID there, a player who changes their verdict counts twice), counts which answers players from each region gave, and writes `src/game/learned.ts`. The engine blends those counts into the drafted weights, which count as `CONFIG.priorAnswers` (20) real answers. It prints real-game accuracy with and without the counts, scoring each game without its own answers, and leaves the file alone when the counts make that worse. It does the same for cities: games that say which city the player is from teach the city questions, and those counts are kept or skipped on their own held-out score. It also refreshes `src/game/stats.ts`, the guess-count snapshot, from both sources. Commit the new `learned.ts` and `stats.ts` and push to deploy them.

## License

[MIT](LICENSE). The fonts in `src/fonts` keep their own SIL Open Font License.
