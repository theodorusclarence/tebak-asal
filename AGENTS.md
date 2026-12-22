# Tebak Asal Daerah

- Commit and push straight to `main`; don't open pull requests (owner, 2026-12-20). Every push to `main` deploys to https://tebak-asal.thcl.dev through Cloudflare Workers Builds, so run `pnpm lint` and `pnpm build` first.
- Player-facing copy is casual Indonesian. The game speaks as "aku" to "kamu"; never mix in "gue" (owner, 2026-12-20). Write "pengen", never "pengin" (owner, 2026-12-22). No handwritten hints under questions, and the result doesn't explain why the game stopped (owner, 2026-12-20). Keep it true to what the app does: answers are saved anonymously in PostHog.
- Questions must not give the answer away: no licence-plate codes, and no question whose options are one landmark list per city (malls, beaches, tourist spots), which players read as "where do you live" (owner and player feedback, 2026-12-22). Food and language are fair clues, even when a dish carries its town's name, like "Dodol Garut".
- Longer games are fine when they buy more cities or better accuracy (owner, 2026-12-20).
