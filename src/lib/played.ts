/** Remembers on this device that the player has finished a game, so the stats page needs no spoiler warning. */
const KEY = 'tebak-asal:played'

export function hasPlayed(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    // Storage blocked: warn every time, which only costs one tap.
    return false
  }
}

export function markPlayed() {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    // Storage blocked; the warning just keeps showing.
  }
}
