export interface Place {
  key: string
  title: string
  detail: string
  latitude: number
  longitude: number
}

interface GeocodingResult {
  id: number
  name: string
  latitude: number
  longitude: number
  admin1?: string
  country?: string
}

/** Searches cities by name with the Open-Meteo geocoding service. */
export async function findPlaces(query: string): Promise<Place[]> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?count=5&name=${encodeURIComponent(query)}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Place search answered ${response.status}`)
  const results: GeocodingResult[] = (await response.json()).results ?? []
  return results.map(r => ({
    key: String(r.id),
    title: r.name,
    detail: [r.admin1 === r.name ? undefined : r.admin1, r.country].filter(Boolean).join(', '),
    latitude: r.latitude,
    longitude: r.longitude,
  }))
}

const SURPRISES: [title: string, latitude: number, longitude: number][] = [
  ['Reykjavik', 64.15, -21.94],
  ['the Pyramids of Giza', 29.98, 31.13],
  ['Machu Picchu', -13.16, -72.54],
  ['the South Pole', -89.99, 0],
  ['Mount Everest', 27.99, 86.93],
  ['Bangkok', 13.75, 100.5],
  ['Easter Island', -27.11, -109.35],
  ['the middle of the Pacific', -5, -150],
  ['Area 51', 37.24, -115.81],
  ['Sydney', -33.87, 151.21],
  ['Paris', 48.86, 2.35],
  ['Timbuktu', 16.77, -3.01],
]

/** Picks a famous place at random, other than the current one. */
export function surprisePlace(current?: string): Place {
  const choices = SURPRISES.filter(([title]) => title !== current)
  const [title, latitude, longitude] = choices[Math.floor(Math.random() * choices.length)]!
  return { key: title, title, detail: '', latitude, longitude }
}
