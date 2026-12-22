// Serves tebak-asal-dash.thcl.dev behind Cloudflare Access. The page and its OneDollarStats
// queries live in the game Worker's Dashboard entrypoint (worker/dashboard.ts), reached only
// through this service binding, so the API key stays there.
export default { fetch: (request, env) => env.TEBAK.fetch(request) }
