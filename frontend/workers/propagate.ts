import { twoline2satrec, type SatRec } from 'satellite.js'
import { earthFixedState } from '../utils/orbit'

export type PropagateRequest = { lines: [string, string][] } | { time: number }

let records: SatRec[] = []

self.onmessage = ({ data }: MessageEvent<PropagateRequest>) => {
  if ('lines' in data) {
    records = data.lines.map(([line1, line2]) => twoline2satrec(line1, line2))
    return
  }
  const date = new Date(data.time)
  const positions = new Float32Array(records.length * 3)
  const velocities = new Float32Array(records.length * 3)
  records.forEach((record, i) => {
    const state = earthFixedState(record, date)
    if (!state) return
    positions.set(state.position, i * 3)
    velocities.set(state.velocity, i * 3)
  })
  self.postMessage({ time: data.time, positions, velocities }, { transfer: [positions.buffer, velocities.buffer] })
}
