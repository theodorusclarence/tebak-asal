# Tebak Asal Daerah

- Commit and push straight to `main`; don't open pull requests (owner, 2026-12-20). Every push to `main` deploys to https://tebak-asal.thcl.dev through Cloudflare Workers Builds, so run `pnpm lint` and `pnpm build` first.
- Player-facing copy is casual Indonesian. Keep it true to what the app does: answers are sent to PostHog without names.
