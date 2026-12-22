import { GUESS_STATS } from '../src/game/stats'
import { fetchPlayerStats } from '../src/lib/posthogQuery'

interface Env {
  ASSETS: Fetcher
  /** PostHog personal API key with query:read, set as a Worker secret. */
  POSTHOG_PERSONAL_API_KEY?: string
  POSTHOG_HOST?: string
}

/** After this long the next request regenerates the stats in the background, like ISR's revalidate. */
const REVALIDATE_MS = 60 * 60 * 1000

/**
 * /api/stats never waits on PostHog: it answers with the last generated stats, or the build-time
 * snapshot before any exist, and regenerates them after the response when they are stale.
 */
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (url.pathname !== '/api/stats') return env.ASSETS.fetch(request)

    const cacheKey = new Request(url.origin + url.pathname)
    const cached = await caches.default.match(cacheKey)
    const generatedAt = Number(cached?.headers.get('X-Generated-At') ?? 0)
    if (Date.now() - generatedAt > REVALIDATE_MS) ctx.waitUntil(regenerate(env, cacheKey))

    return new Response(cached ? cached.body : JSON.stringify(GUESS_STATS), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
    })
  },
} satisfies ExportedHandler<Env>

async function regenerate(env: Env, cacheKey: Request) {
  if (!env.POSTHOG_PERSONAL_API_KEY) return
  try {
    const stats = await fetchPlayerStats(env.POSTHOG_PERSONAL_API_KEY, env.POSTHOG_HOST)
    // Kept for a month, so a quiet week still serves the last numbers instead of the snapshot.
    const headers = { 'Cache-Control': 'public, max-age=2592000', 'X-Generated-At': String(Date.now()) }
    await caches.default.put(cacheKey, Response.json(stats, { headers }))
  } catch (error) {
    console.error(error)
  }
}
