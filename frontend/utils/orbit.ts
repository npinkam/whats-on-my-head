import { ecfToLookAngles, eciToEcf, geodeticToEcf, gstime, jday, propagate, type SatRec } from 'satellite.js'

export type Vec3 = [number, number, number]

export const EARTH_RADIUS_KM = 6371
export const DEG = Math.PI / 180
/** Lowest elevation, in degrees, that counts as above the observer. */
export const OVERHEAD_DEG = 30
/** Lowest elevation, in degrees, at which a pass counts as visible from the ground. */
export const PASS_DEG = 10

const EARTH_SPIN_RAD_S = 7.2921159e-5
const EARTH_GM_KM3_S2 = 398600.4418

/** Observer on the ground, with its local axes in the Earth-fixed frame. */
export interface Observer {
  latitude: number
  longitude: number
  position: Vec3
  east: Vec3
  up: Vec3
  north: Vec3
}

export interface LookAngles {
  elevation: number
  azimuth: number
  rangeKm: number
}

export interface Pass {
  start: Date
  azimuth: number
}

export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!

export function createObserver(latitude: number, longitude: number): Observer {
  const lat = latitude * DEG
  const lon = longitude * DEG
  const { x, y, z } = geodeticToEcf({ latitude: lat, longitude: lon, height: 0 })
  return {
    latitude,
    longitude,
    position: [x, y, z],
    east: [-Math.sin(lon), Math.cos(lon), 0],
    up: [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)],
    north: [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)],
  }
}

/**
 * Returns the Earth-fixed position (km) and velocity (km/s), or null when the orbit can't be propagated.
 * A fixed `siderealAngle` stops the Earth's rotation, so a series of positions draws the orbit's ellipse.
 */
export function earthFixedState(record: SatRec, date: Date, siderealAngle = gstime(date)) {
  const state = propagate(record, date)
  if (!state?.position || !state.velocity) return null
  const { x, y, z } = eciToEcf(state.position, siderealAngle)
  if (!Number.isFinite(x + y + z)) return null
  const v = eciToEcf(state.velocity, siderealAngle)
  return {
    position: [x, y, z] as Vec3,
    velocity: [v.x + EARTH_SPIN_RAD_S * y, v.y - EARTH_SPIN_RAD_S * x, v.z] as Vec3,
  }
}

export function lookAngles(observer: Observer, position: ArrayLike<number>): LookAngles {
  const place = { latitude: observer.latitude * DEG, longitude: observer.longitude * DEG, height: 0 }
  const look = ecfToLookAngles(place, { x: position[0]!, y: position[1]!, z: position[2]! })
  return { elevation: look.elevation / DEG, azimuth: (look.azimuth / DEG) % 360, rangeKm: look.rangeSat }
}

export function lookAt(record: SatRec, observer: Observer, date: Date): LookAngles | null {
  const state = earthFixedState(record, date)
  return state && lookAngles(observer, state.position)
}

/** Finds the first time within a day that the satellite is at or above PASS_DEG, or null when it isn't. */
export function nextPass(record: SatRec, observer: Observer, from: Date): Pass | null {
  for (let minute = 0; minute <= 1440; minute += 0.5) {
    const date = new Date(from.getTime() + minute * 60_000)
    const look = lookAt(record, observer, date)
    if (!look) return null
    if (look.elevation >= PASS_DEG) return { start: date, azimuth: look.azimuth }
  }
  return null
}

/** Finds when the satellite drops below the horizon, or null when it stays up for a day. */
export function setTime(record: SatRec, observer: Observer, from: Date): Date | null {
  for (let minute = 0; minute <= 1440; minute += 0.5) {
    const date = new Date(from.getTime() + minute * 60_000)
    const look = lookAt(record, observer, date)
    if (!look || look.elevation < 0) return date
  }
  return null
}

/**
 * Returns the unit vector to the sun in the Earth-fixed frame.
 * The formula is the approximation at https://aa.usno.navy.mil/faq/sun_approx.
 */
export function sunDirection(date: Date): Vec3 {
  const days = jday(date) - 2451545
  const meanLongitude = (280.459 + 0.98564736 * days) * DEG
  const anomaly = (357.529 + 0.98560028 * days) * DEG
  const longitude = meanLongitude + (1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * DEG
  const tilt = 23.439 * DEG
  const x = Math.cos(longitude)
  const y = Math.cos(tilt) * Math.sin(longitude)
  const angle = gstime(date)
  return [
    Math.cos(angle) * x + Math.sin(angle) * y,
    -Math.sin(angle) * x + Math.cos(angle) * y,
    Math.sin(tilt) * Math.sin(longitude),
  ]
}

export const sunElevation = (observer: Observer, date: Date) => Math.asin(dot(sunDirection(date), observer.up)) / DEG

export const periodMinutes = (record: SatRec) => (2 * Math.PI) / record.no

export const speedKmH = (radiusKm: number, record: SatRec) => {
  const semiMajorAxis = Math.cbrt(EARTH_GM_KM3_S2 * ((periodMinutes(record) * 60) / (2 * Math.PI)) ** 2)
  return Math.sqrt(EARTH_GM_KM3_S2 * (2 / radiusKm - 1 / semiMajorAxis)) * 3600
}

export const DIRECTIONS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
export const compass = (azimuth: number) => DIRECTIONS[Math.round(azimuth / 45) % 8]!
