import { finalPlace, stopReason, topRegions } from '../game/engine'
import { REGIONS } from '../game/regions'
import type { GameState, RegionId } from '../game/types'

/**
 * PostHog stays off unless a project key is set at build time (VITE_POSTHOG_KEY). It loads after
 * the game, so it never delays the first screen; events sent before it loads wait for it.
 */
const KEY = import.meta.env.VITE_POSTHOG_KEY as string | undefined
const posthog = KEY
  ? import('posthog-js').then(({ default: client }) => {
      client.init(KEY, {
        api_host: (import.meta.env.VITE_POSTHOG_HOST as string | undefined) ?? 'https://us.i.posthog.com',
        person_profiles: 'identified_only',
        // The free plan allows 1M events a month. Automatic click and page tracking alone filled
        // half of it; OneDollarStats already counts page views.
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        rageclick: false,
        disable_surveys: true,
      })
      return client
    })
  : null

declare global {
  interface Window {
    stonks?: { event: (name: string, props?: Record<string, string>) => void }
  }
}

/**
 * OneDollarStats has no event cap, so every event goes there too, while PostHog's free quota is
 * used up. Its props must be strings; each answer becomes its own prop, and the per-round id is
 * left out because it would only add a row per game.
 */
function stonksProps({ answers, ...properties }: Record<string, unknown>) {
  const props: Record<string, string> = {}
  for (const [key, value] of Object.entries({ ...properties, ...(answers as object) })) {
    if (value == null || key === 'game_id') continue
    props[key] = typeof value === 'number' && !Number.isInteger(value) ? value.toFixed(2) : String(value)
  }
  return props
}

/** Sent to OneDollarStats only: these come once per answer or click, too many for PostHog's quota. */
function count(event: string, properties: Record<string, unknown>) {
  window.stonks?.event(event, stonksProps(properties))
}

function capture(event: string, properties: Record<string, unknown>) {
  count(event, properties)
  void posthog?.then((client) => client.capture(event, properties))
}

/** Ties every event of one round together, so answers can be joined to the verdict. */
let gameId = ''

/** A new round gets a new id. */
export function newRound() {
  gameId = crypto.randomUUID()
  count('game_started', {})
}

export function trackAnswer(game: GameState) {
  const step = game.steps.at(-1)
  if (!step) return
  count('question_answered', {
    question_id: step.questionId,
    option_id: step.optionId,
    position: game.steps.length,
    top_region: step.top.region,
    top_p: step.top.p,
  })
}

/** The joke question before the reveal. Its own event, so it never reaches calibration. */
export function trackTeaser(region: RegionId, optionId: string, answer: string) {
  count('teaser_answered', { region, option_id: optionId, answer })
}

/** What the player did on the reveal: answered, tapped Ada deh, or let its countdown run out. */
export function trackRevealChoice(choice: Verdict | 'ada_deh' | 'timeout') {
  count('reveal_choice', { choice })
}

export type Verdict = 'tepat' | 'meleset'

/**
 * One event per verdict carrying every answer, so calibrating weights needs no joins. `actual` is
 * 'lainnya' when the player's home isn't one of the regions; `actualOther` is the place they type.
 */
export function trackVerdict(
  game: GameState,
  guess: RegionId,
  verdict: Verdict,
  actual?: RegionId | 'lainnya',
  actualOther?: string,
  actualPlace?: string,
) {
  const ranking = topRegions(game.posterior, REGIONS.length).map((r) => r.region)
  capture('game_verdict', {
    game_id: gameId,
    verdict,
    guess,
    actual: verdict === 'tepat' ? guess : actual,
    actual_rank: actual === 'lainnya' ? null : actual ? ranking.indexOf(actual) + 1 : 1,
    actual_other: actualOther,
    guess_place: finalPlace(game)?.id ?? null,
    actual_place: verdict === 'tepat' ? (finalPlace(game)?.id ?? null) : (actualPlace ?? null),
    confidence: game.posterior[guess],
    questions: game.steps.length,
    stop_reason: stopReason(game),
    answers: Object.fromEntries(game.steps.map((s) => [s.questionId, s.optionId])),
  })
}

export function trackMadeByClick(from: 'start' | 'result' | 'verdict') {
  capture('made_by_clicked', { game_id: gameId, from })
}

export function trackReveal(game: GameState, guess: RegionId, stop: string | null) {
  capture('game_revealed', {
    game_id: gameId,
    guess,
    guess_place: finalPlace(game)?.id ?? null,
    confidence: game.posterior[guess],
    questions: game.steps.length,
    stop_reason: stop,
  })
}

/** Where the stats page was opened from; `link` when it was the first page loaded. */
export function trackStatsOpened(from: 'start' | 'result' | 'link') {
  capture('stats_opened', { game_id: gameId || null, from })
}

export function trackStatsShared(card: string, method: 'share' | 'copy') {
  capture('stats_shared', { game_id: gameId || null, card, method })
}

/** A card's "Lihat per daerah" list was opened. */
export function trackStatsRegionsOpened(card: string) {
  capture('stats_regions_opened', { game_id: gameId || null, card })
}

/** The spoiler warning before a first game: started a game, opened the stats anyway, or closed it. */
export function trackStatsSpoiler(choice: 'play' | 'view' | 'close') {
  capture('stats_spoiler_choice', { choice })
}

/** "Coba tebak" at the end of the stats page; the game_started that follows gets its own id. */
export function trackStatsPlay() {
  capture('stats_play_clicked', { game_id: gameId || null })
}
