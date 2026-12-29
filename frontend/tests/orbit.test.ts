import { describe, expect, it } from 'vitest'
import { catalogAgeDays, findSatellites, Orbit, toSatellite } from '../utils/catalog'
import { compass, createObserver, earthFixedState, lookAngles, lookAt, nextPass, PASS_DEG, setTime, speedKmH, sunElevation } from '../utils/orbit'
import { skyColors } from '../utils/skyColor'
import { hairstyle, highlights, surveySky } from '../utils/survey'

const ISS = {
  norad_cat_id: 25544,
  name: 'ISS (ZARYA)',
  tle_line1: '1 25544U 98067A   24001.50000000  .00016717  00000-0  10270-3 0  9993',
  tle_line2: '2 25544  51.6416 208.9163 0006703  40.5765 159.9227 15.72125391999999',
}
const HIMAWARI = {
  norad_cat_id: 40267,
  name: 'HIMAWARI-8',
  tle_line1: '1 40267U 14060A   26363.31068032  .00000000  00000+0  00000+0 0  9991',
  tle_line2: '2 40267   0.0214  27.5503 0000632 276.6810  46.0598  1.00269699 44711',
}
const NAVSTAR = {
  norad_cat_id: 24876,
  name: 'NAVSTAR 43 (USA 132)',
  tle_line1: '1 24876U 97035A   26363.14604596 -.00000022  00000+0  00000+0 0  9999',
  tle_line2: '2 24876  56.1122  90.9545 0107035  59.4094 301.6611  2.00565009215862',
}
const NOON = new Date('2024-01-01T12:00:00Z')
const tokyo = createObserver(35.68, 139.69)
const SKYFIELD = { elevation: -24.228, azimuth: 201.792, rangeKm: 5996.5 }

describe('look angles', () => {
  it('sees a point over the observer straight up', () => {
    const above = tokyo.position.map((x, i) => x + tokyo.up[i]! * 500)
    const look = lookAngles(tokyo, above)
    expect(look.elevation).toBeCloseTo(90, 3)
    expect(look.rangeKm).toBeCloseTo(500, 6)
  })

  it('measures azimuth clockwise from north', () => {
    const east = tokyo.position.map((x, i) => x + tokyo.east[i]! * 100)
    expect(lookAngles(tokyo, east).azimuth).toBeCloseTo(90, 6)
    expect(compass(350)).toBe('north')
    expect(compass(225)).toBe('south-west')
  })

  // Reference: Skyfield 1.54, wgs84.latlon(35.68, 139.69), same TLE and time.
  it('agrees with Skyfield on the ISS', () => {
    const look = lookAt(toSatellite(ISS)!.record, tokyo, NOON)!
    expect(look.elevation).toBeCloseTo(SKYFIELD.elevation, 1)
    expect(look.azimuth).toBeCloseTo(SKYFIELD.azimuth, 1)
    expect(Math.abs(look.rangeKm - SKYFIELD.rangeKm)).toBeLessThan(5)
  })
})

describe('motion', () => {
  it('has a velocity that leads to the position one second later', () => {
    const { record } = toSatellite(ISS)!
    const now = earthFixedState(record, NOON)!
    const later = earthFixedState(record, new Date(NOON.getTime() + 1000))!
    now.position.forEach((x, i) => expect(Math.abs(x + now.velocity[i]! - later.position[i]!)).toBeLessThan(0.01))
  })

  it('gives the orbital speed of the ISS', () => {
    const { record } = toSatellite(ISS)!
    expect(Math.abs(speedKmH(Math.hypot(...earthFixedState(record, NOON)!.position), record) - 27_600)).toBeLessThan(100)
  })
})

describe('passes', () => {
  it('starts a pass at the lowest visible elevation and ends it below the horizon', () => {
    const { record } = toSatellite(ISS)!
    const pass = nextPass(record, tokyo, NOON)!
    expect(lookAt(record, tokyo, pass.start)!.elevation).toBeGreaterThanOrEqual(PASS_DEG)
    expect(lookAt(record, tokyo, new Date(pass.start.getTime() - 30_000))!.elevation).toBeLessThan(PASS_DEG)
    const end = setTime(record, tokyo, pass.start)!
    expect(end.getTime()).toBeGreaterThan(pass.start.getTime())
    expect(end.getTime() - pass.start.getTime()).toBeLessThan(12 * 60_000)
  })
})

describe('sun', () => {
  it('is overhead at the subsolar point of the June solstice', () => {
    expect(sunElevation(createObserver(23.44, 0), new Date('2024-06-20T12:02:00Z'))).toBeGreaterThan(89)
  })
})

describe('sky colour', () => {
  it('blends the two nearest stops', () => {
    expect(skyColors(-5)).toEqual({ top: [36, 49, 129], bottom: [139, 80, 136] })
    expect(skyColors(90)).toEqual(skyColors(12))
  })
})

describe('catalog', () => {
  it('tells low, higher and fixed orbits apart', () => {
    expect([ISS, NAVSTAR, HIMAWARI].map(row => toSatellite(row)!.orbit)).toEqual([Orbit.Low, Orbit.Higher, Orbit.Fixed])
  })

  it('lists the shortest title first', () => {
    const all = [ISS, HIMAWARI, NAVSTAR].map(row => toSatellite(row)!)
    expect(findSatellites(all, 'a').map(s => s.title)).toEqual(['GPS', 'Himawari-8', 'International Space Station'])
  })

  it('names and groups known families', () => {
    expect(toSatellite(ISS)).toMatchObject({ title: 'International Space Station', group: 'crewed', orbit: Orbit.Low })
    expect(toSatellite({ ...ISS, name: 'STARLINK-1234' })).toMatchObject({ title: 'Starlink-1234', group: 'internet' })
    expect(toSatellite({ ...ISS, name: 'ONEWEB-0320' })).toMatchObject({ title: 'OneWeb-0320' })
    expect(toSatellite({ ...ISS, name: 'COSMOS 2545 [GLONASS-M]' })).toMatchObject({ title: 'GLONASS', group: 'navigation' })
    expect(toSatellite({ ...ISS, name: 'SOMETHING 1' })).toMatchObject({ title: 'Something 1', group: 'other' })
  })

  it('rejects a row with unusable orbit data', () => {
    expect(toSatellite({ ...ISS, tle_line2: '' })).toBeNull()
  })

  it('finds satellites by title, catalog name and NORAD id', () => {
    const all = [toSatellite(ISS)!]
    for (const query of ['space station', 'zarya', '25544']) expect(findSatellites(all, query)).toHaveLength(1)
    expect(findSatellites(all, 'hubble')).toHaveLength(0)
  })

  it('reports the age of the orbit data', () => {
    expect(catalogAgeDays([toSatellite(ISS)!], new Date('2024-01-05T12:00:00Z'))).toBeCloseTo(4, 3)
    // The ISS data is from 2024 and the other two are from 2026, so the median is the NAVSTAR epoch.
    expect(catalogAgeDays([HIMAWARI, ISS, NAVSTAR].map(row => toSatellite(row)!), new Date('2026-12-30T00:00:00Z'))).toBeCloseTo(0.854, 3)
  })
})

describe('survey', () => {
  const names = ['STARLINK-1', 'STARLINK-2', 'ISS (ZARYA)', 'NAVSTAR 1', 'STARLINK-3']
  const satellites = names.map(name => toSatellite({ ...ISS, name })!)
  const at = (up: number, east: number) => tokyo.position.map((x, i) => x + tokyo.up[i]! * up + tokyo.east[i]! * east)
  const positions = new Float32Array([at(500, 0), at(500, 50), at(500, 100), at(100, 500), at(-500, 0)].flat())
  const batch = { time: 0, positions, velocities: new Float32Array(positions.length) }

  it('splits the sky into above and low, highest first', () => {
    const { sky, above } = surveySky(satellites, batch, tokyo, null)
    expect(sky.map(s => s.index)).toEqual([0, 1, 2, 3])
    expect(above.map(s => s.index)).toEqual([0, 1, 2])
  })

  it('keeps only the chosen group', () => {
    expect(surveySky(satellites, batch, tokyo, 'navigation').sky.map(s => s.index)).toEqual([3])
  })

  it('highlights one satellite per family, crewed first', () => {
    expect(highlights(surveySky(satellites, batch, tokyo, null), satellites, 5).map(s => s.index)).toEqual([2, 0])
  })

  it('has a hairstyle for an empty sky', () => {
    expect(hairstyle(0)).toBe('Completely bald.')
  })
})
