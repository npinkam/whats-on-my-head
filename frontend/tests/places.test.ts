import { describe, expect, it } from 'vitest'
import { findBigCities } from '../utils/places'

const titles = (query: string) => findBigCities(query).map(p => p.title)

describe('findBigCities', () => {
  it('matches the start of a name, without case or accents', () => {
    expect(titles('tok')).toEqual(['Tokyo'])
    expect(titles('SAO')).toEqual(['São Paulo'])
    expect(titles('yo')).toEqual([])
  })

  it('puts the largest city first', () => {
    expect(titles('ban')[0]).toBe('Bangkok')
    expect(titles('m')).toEqual(['Mumbai', 'Mexico City', 'Moscow'])
  })
})
