import type { Group, Satellite } from './catalog'
import { dot, lookAngles, OVERHEAD_DEG, type LookAngles, type Observer } from './orbit'

/** Positions (km) and velocities (km/s) of the whole catalog at one time, three numbers per satellite. Zeros mark an orbit that can't be propagated. */
export interface Batch {
  time: number
  positions: Float32Array
  velocities: Float32Array
}

export interface Sighting extends LookAngles {
  index: number
}

export interface Survey {
  /** Satellites over the horizon in the chosen group. */
  sky: Sighting[]
  /** Satellites at or above OVERHEAD_DEG in the chosen group, highest first. */
  above: Sighting[]
}

export function surveySky(satellites: Satellite[], batch: Batch, observer: Observer, group: Group | null): Survey {
  const sky: Sighting[] = []
  const horizon = dot(observer.position, observer.up)
  for (let index = 0; index < satellites.length; index++) {
    const position = batch.positions.subarray(index * 3, index * 3 + 3)
    if (dot(position, observer.up) <= horizon) continue
    if (group && satellites[index]!.group !== group) continue
    sky.push({ index, ...lookAngles(observer, position) })
  }
  const above = sky.filter(s => s.elevation >= OVERHEAD_DEG).sort((a, b) => b.elevation - a.elevation)
  return { sky, above }
}

/** Picks the highest satellite of each family except 'Other', with crewed ones first. */
export function highlights(survey: Survey, satellites: Satellite[], limit: number): Sighting[] {
  const families = new Set<string>()
  const picks = survey.above.filter(({ index }) => {
    const { family } = satellites[index]!
    if (family === 'Other' || families.has(family)) return false
    families.add(family)
    return true
  })
  const crewed = (s: Sighting) => Number(satellites[s.index]!.group === 'crewed')
  return picks.sort((a, b) => crewed(b) - crewed(a)).slice(0, limit)
}

/** Returns what Earth says about the number of satellites above the observer. */
export function hairstyle(count: number) {
  if (count === 0) return 'Completely bald.'
  if (count < 40) return 'A few loose strands.'
  if (count < 150) return 'A tidy short cut.'
  if (count < 300) return 'A full head of hair.'
  return 'Time for a haircut.'
}
