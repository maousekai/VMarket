import { describe, expect, it, vi } from 'vitest'
import { distanceMeters, matchTrail, roadRoute, thinTrail } from './roadRoute'

const ok = (body) => vi.fn(async () => ({ ok: true, json: async () => body }))
const a = { latitude: 16.06, longitude: 108.22 }
const b = { latitude: 16.07, longitude: 108.23 }

describe('roadRoute', () => {
  it('measures distance in metres', () => {
    expect(Math.round(distanceMeters(a, { latitude: 16.061, longitude: 108.22 }))).toBe(111)
  })

  it('drops jitter points closer than 15 m and keeps at most 100 points', () => {
    const jitter = [a, { latitude: 16.06005, longitude: 108.22 }, b]
    expect(thinTrail(jitter)).toEqual([a, b])
    const long = Array.from({ length: 150 }, (_, i) => ({
      latitude: 16 + i * 0.001,
      longitude: 108,
    }))
    expect(thinTrail(long)).toHaveLength(100)
  })

  it('snaps the travelled trail to roads with OSRM map matching', async () => {
    const fetchImpl = ok({
      code: 'Ok',
      matchings: [
        {
          geometry: {
            coordinates: [
              [108.22, 16.06],
              [108.225, 16.065],
              [108.23, 16.07],
            ],
          },
        },
      ],
    })
    const points = await matchTrail([a, b], { base: 'https://osrm.test', fetchImpl })
    expect(points).toEqual([a, { latitude: 16.065, longitude: 108.225 }, b])
    expect(fetchImpl.mock.calls[0][0]).toBe(
      'https://osrm.test/match/v1/driving/108.220000,16.060000;108.230000,16.070000?overview=full&geometries=geojson&tidy=true&radiuses=40;40',
    )
  })

  it('returns the road route with distance and duration', async () => {
    const fetchImpl = ok({
      code: 'Ok',
      routes: [
        {
          distance: 2100,
          duration: 420,
          geometry: {
            coordinates: [
              [108.22, 16.06],
              [108.23, 16.07],
            ],
          },
        },
      ],
    })
    expect(await roadRoute(a, b, { base: 'https://osrm.test', fetchImpl })).toEqual({
      points: [a, b],
      distance: 2100,
      duration: 420,
    })
  })

  it('falls back (null) when OSRM fails so the map keeps the raw line', async () => {
    const failing = vi.fn(async () => {
      throw new Error('offline')
    })
    expect(await matchTrail([a, b], { fetchImpl: failing })).toBeNull()
    expect(await roadRoute(a, b, { fetchImpl: ok({ code: 'NoRoute' }) })).toBeNull()
  })
})
