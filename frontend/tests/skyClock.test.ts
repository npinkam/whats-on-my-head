import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { LOOKAHEAD_MINUTES, useSkyClock } from '../composables/useSkyClock'

beforeEach(() => {
  vi.stubGlobal('ref', ref)
  vi.useFakeTimers({ now: 0 })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('runs ahead when sped up, and keeps the lead at normal speed', () => {
  const clock = useSkyClock()
  clock.setFast(true)
  vi.advanceTimersByTime(60_000)
  expect(clock.now()).toBe(120 * 60_000)
  clock.setFast(false)
  vi.advanceTimersByTime(60_000)
  expect(clock.now()).toBe(121 * 60_000)
})

it('stops a day ahead', () => {
  const clock = useSkyClock()
  clock.setFast(true)
  vi.advanceTimersByTime(3_600_000)
  expect(clock.minutesAhead()).toBe(LOOKAHEAD_MINUTES)
})
