import { jday, twoline2satrec, type SatRec } from 'satellite.js'
import { periodMinutes } from './orbit'

/** Purpose of a satellite, as the filter chips group it. */
export type Group = 'internet' | 'navigation' | 'earth' | 'crewed' | 'other'

/** Kind of orbit, whose number picks the colour in the shaders. */
export enum Orbit { Low, Higher, Fixed }

export interface CatalogRow {
  norad_cat_id: number
  name: string
  tle_line1: string
  tle_line2: string
}

export interface Satellite {
  id: number
  name: string
  title: string
  /** Family name shared by satellites of one system, such as "Starlink". */
  family: string
  purpose: string
  group: Group
  orbit: Orbit
  record: SatRec
}

export const GROUPS: { id: Group, label: string, adjective: string }[] = [
  { id: 'internet', label: 'Internet and phone', adjective: 'internet and phone ' },
  { id: 'navigation', label: 'Navigation', adjective: 'navigation ' },
  { id: 'earth', label: 'Watching Earth', adjective: 'Earth-\u2060watching ' },
  { id: 'crewed', label: 'Crewed', adjective: 'crewed ' },
]

type Family = [pattern: RegExp, family: string, purpose: string, group: Group]

const FAMILIES: Family[] = [
  [/^ISS \(ZARYA/, 'International Space Station', 'A crewed laboratory', 'crewed'],
  [/^CSS \(TIANHE/, 'Tiangong', 'The Chinese space station', 'crewed'],
  [/^(ISS|CSS) \(/, 'Other', 'A part of a space station', 'crewed'],
  [/^(SOYUZ-MS|SHENZHOU|CREW DRAGON)/, 'Crew ship', 'Takes people to a space station', 'crewed'],
  [/^HST$/, 'Hubble', 'A space telescope', 'other'],
  [/^CXO$/, 'Chandra', 'An X-ray telescope', 'other'],
  [/^PROBA-3/, 'Proba-3', 'Studies the Sun', 'other'],
  [/^STARLINK/, 'Starlink', 'Gives internet access', 'internet'],
  [/^ONEWEB/, 'OneWeb', 'Gives internet access', 'internet'],
  [/^KUIPER/, 'Kuiper', 'Gives internet access', 'internet'],
  [/^QIANFAN/, 'Qianfan', 'Gives internet access', 'internet'],
  [/^HULIANWANG/, 'Hulianwang', 'Gives internet access', 'internet'],
  [/^IRIDIUM/, 'Iridium', 'Connects satellite phones', 'internet'],
  [/^GLOBALSTAR/, 'Globalstar', 'Connects satellite phones', 'internet'],
  [/^O3B/, 'O3b', 'Gives internet access', 'internet'],
  [/^(INTELSAT|EUTELSAT|INMARSAT|SES-|GALAXY|ASTRA|ECHOSTAR)/, 'Broadcast satellite', 'Sends TV, phone and data', 'internet'],
  [/^NAVSTAR/, 'GPS', 'Helps your phone find where it is', 'navigation'],
  [/^GSAT0/, 'Galileo', 'European navigation', 'navigation'],
  [/GLONASS/, 'GLONASS', 'Russian navigation', 'navigation'],
  [/^BEIDOU/, 'BeiDou', 'Chinese navigation', 'navigation'],
  [/^QZS/, 'Michibiki', 'Japanese navigation', 'navigation'],
  [/^HIMAWARI/, 'Himawari', 'Takes weather pictures of Asia', 'earth'],
  [/^(NOAA|SUOMI|GOES|METEOR-M|METOP|METEOSAT|FENGYUN)/, 'Weather satellite', 'Watches the weather', 'earth'],
  [/^LANDSAT/, 'Landsat', 'Photographs land', 'earth'],
  [/^SENTINEL/, 'Sentinel', 'Watches land and sea', 'earth'],
  [/^GRUS/, 'GRUS', 'Photographs land', 'earth'],
  [/^(FLOCK|SKYSAT)/, 'Planet', 'Photographs land', 'earth'],
  [/^(TERRA|AQUA|AURA)$/, 'NASA Earth', 'Studies the climate', 'earth'],
  [/^(ICEYE|CAPELLA|JILIN|GAOFEN|YAOGAN|SUPERVIEW|WORLDVIEW|NUSAT|LEMUR|HAWK|HAIYANG)/, 'Earth watcher', 'Watches Earth from above', 'earth'],
]

/** Families whose name replaces the catalog name as the title. */
const RENAMED = new Set(['International Space Station', 'Tiangong', 'Hubble', 'Chandra', 'GPS', 'Galileo', 'GLONASS', 'Michibiki'])

function readableName(name: string, family: string) {
  const plain = name.replace(/\s*[[(].*$/, '')
  if (plain.toLowerCase().startsWith(family.toLowerCase())) return family + plain.slice(family.length)
  return plain.replace(/[A-Z]{5,}/g, word => word[0] + word.slice(1).toLowerCase())
}

function orbitOf(record: SatRec): Orbit {
  const turnsPerDay = 1440 / periodMinutes(record)
  if (turnsPerDay > 0.9 && turnsPerDay < 1.1) return Orbit.Fixed
  return turnsPerDay < 11 ? Orbit.Higher : Orbit.Low
}

/** Builds a satellite from a catalog row, or returns null when its orbit data is unusable. */
export function toSatellite(row: CatalogRow): Satellite | null {
  const record = twoline2satrec(row.tle_line1, row.tle_line2)
  if (record.error || !(record.no > 0)) return null
  const match = FAMILIES.find(([pattern]) => pattern.test(row.name))
  const family = match?.[1] ?? 'Other'
  return {
    id: row.norad_cat_id,
    name: row.name,
    title: RENAMED.has(family) ? family : readableName(row.name, family),
    family,
    purpose: match?.[2] ?? 'No short description yet',
    group: match?.[3] ?? 'other',
    orbit: orbitOf(record),
    record,
  }
}

/** Age, in days, of the median orbit data in the catalog. */
export function catalogAgeDays(satellites: Satellite[], now: Date) {
  const epochs = satellites.map(s => s.record.jdsatepoch).sort((a, b) => a - b)
  return jday(now) - epochs[Math.floor(epochs.length / 2)]!
}

export function findSatellites(satellites: Satellite[], query: string, limit = 6) {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const found: Satellite[] = []
  for (const s of satellites) {
    if (s.title.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || String(s.id) === q) found.push(s)
  }
  return found.sort((a, b) => a.title.length - b.title.length).slice(0, limit)
}
