export type Rgb = [number, number, number]

export interface SkyColors {
  top: Rgb
  bottom: Rgb
}

/** Page colours by the sun's elevation in degrees, each dark enough for white text. */
const STOPS: [elevation: number, top: string, bottom: string][] = [
  [-18, '#0b1650', '#27409a'],
  [-8, '#1d2470', '#6d4a94'],
  [-2, '#2a3d92', '#a9557c'],
  [4, '#2a4b9c', '#a85a62'],
  [12, '#1c52a0', '#3370b4'],
]

const parse = (hex: string) => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb
const mix = (a: Rgb, b: Rgb, t: number) => a.map((x, i) => Math.round(x + (b[i]! - x) * t)) as Rgb

export function skyColors(sunElevation: number): SkyColors {
  const next = STOPS.findIndex(([elevation]) => elevation > sunElevation)
  if (next === 0) return { top: parse(STOPS[0]![1]), bottom: parse(STOPS[0]![2]) }
  if (next === -1) return { top: parse(STOPS.at(-1)![1]), bottom: parse(STOPS.at(-1)![2]) }
  const [low, lowTop, lowBottom] = STOPS[next - 1]!
  const [high, highTop, highBottom] = STOPS[next]!
  const t = (sunElevation - low) / (high - low)
  return { top: mix(parse(lowTop), parse(highTop), t), bottom: mix(parse(lowBottom), parse(highBottom), t) }
}

export const css = ([r, g, b]: Rgb) => `rgb(${r} ${g} ${b})`
