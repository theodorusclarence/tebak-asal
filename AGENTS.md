# Tebak Asal Daerah

- Commit and push straight to `main`; don't open pull requests (owner, 2026-12-20). Every push to `main` deploys to https://tebak-asal.thcl.dev through Cloudflare Workers Builds, so run `pnpm lint` and `pnpm build` first.
- Player-facing copy is casual Indonesian. The game speaks as "aku" to "kamu"; never mix in "gue" (owner, 2026-12-20). Write "pengen", never "pengin" (owner, 2026-12-22). No handwritten hints under questions, and the result doesn't explain why the game stopped (owner, 2026-12-20). Keep it true to what the app does: answers are saved anonymously in PostHog.
- Longer games are fine when they buy more cities or better accuracy (owner, 2026-12-20).
