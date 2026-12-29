const MINUTE_MS = 60_000
export const LOOKAHEAD_MINUTES = 24 * 60
/** Speed of the fast clock, as a multiple of real time. */
const FAST = 120

/** Returns the clock of the scene, which can run ahead of real time by up to LOOKAHEAD_MINUTES. */
export function useSkyClock() {
  const offsetMs = ref(0)
  const fast = ref(false)
  let startedAt = 0

  const currentOffset = () => {
    const extra = fast.value ? (Date.now() - startedAt) * (FAST - 1) : 0
    return Math.min(offsetMs.value + extra, LOOKAHEAD_MINUTES * MINUTE_MS)
  }

  const now = () => Date.now() + currentOffset()

  function setFast(value: boolean) {
    offsetMs.value = currentOffset()
    startedAt = Date.now()
    fast.value = value && offsetMs.value < LOOKAHEAD_MINUTES * MINUTE_MS
  }

  function setMinutes(minutes: number) {
    fast.value = false
    offsetMs.value = minutes * MINUTE_MS
  }

  const minutesAhead = () => currentOffset() / MINUTE_MS

  return { now, fast, setFast, setMinutes, minutesAhead }
}
