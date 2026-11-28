import * as Location from 'expo-location'
import * as SecureStore from 'expo-secure-store'
import { signOutLocally } from '../api/client'
import { sendLocations } from '../api/deliveryApi'
import {
  pushLocation,
  resetThrottleForTests,
  startTracking,
  stopTracking,
} from './locationTracking'

jest.mock('../api/deliveryApi', () => ({
  ...jest.requireActual('../api/deliveryApi'),
  sendLocations: jest.fn(),
}))

const coords = { latitude: 16.05, longitude: 108.2 }
const batch = (outcomes) => ({
  results: Object.entries(outcomes).map(([assignmentId, result]) => ({ assignmentId, result })),
})
const apiError = (status, code) =>
  Object.assign(new Error(code), { response: { status, data: { error: { code } } } })

beforeEach(() => {
  SecureStore.__store.clear()
  resetThrottleForTests()
  jest.clearAllMocks()
  sendLocations.mockResolvedValue(batch({ a1: 'OK', a2: 'OK' }))
})

describe('startTracking', () => {
  it('uses the background task when "always" permission is granted', async () => {
    Location.requestBackgroundPermissionsAsync.mockResolvedValueOnce({ status: 'granted' })
    expect(await startTracking(['a1'])).toBe('background')
    expect(Location.startLocationUpdatesAsync).toHaveBeenCalledWith(
      'vmarket-shipper-location',
      expect.objectContaining({
        timeInterval: 15000,
        foregroundService: expect.objectContaining({ notificationTitle: expect.any(String) }),
      }),
    )
  })

  it('falls back to foreground-only tracking without background permission', async () => {
    expect(await startTracking(['a1'])).toBe('foreground')
    expect(Location.startLocationUpdatesAsync).not.toHaveBeenCalled()
  })

  it('reports a denied location permission without asking again', async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValueOnce({ status: 'denied' })
    expect(await startTracking(['a1'])).toBe('denied')
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled()
  })

  // Review PR 68 lan 5, muc 1.1: moi lan xin quyen Android mo GrantPermissionsActivity, app quay ve
  // foreground thi tai lai va goi startTracking lan nua -> vong lap, Android dong cua so app.
  it('does not request the foreground permission again when it is already granted', async () => {
    for (let i = 0; i < 5; i += 1) await startTracking(['a1'])
    expect(Location.getForegroundPermissionsAsync).toHaveBeenCalledTimes(5)
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled()
  })

  it('asks for the foreground permission only while it is still undetermined', async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValueOnce({ status: 'undetermined' })
    Location.requestForegroundPermissionsAsync.mockResolvedValueOnce({ status: 'denied' })
    expect(await startTracking(['a1'])).toBe('denied')
    Location.getForegroundPermissionsAsync.mockResolvedValueOnce({ status: 'denied' })
    expect(await startTracking(['a1'])).toBe('denied')
    expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1)
  })
})

describe('pushLocation', () => {
  it('sends one point to every moving trip and throttles below 10 seconds', async () => {
    await startTracking(['a1', 'a2'])
    expect(await pushLocation(coords, 100_000)).toEqual({ sent: true, error: undefined })
    expect(sendLocations).toHaveBeenCalledTimes(1)
    expect(sendLocations).toHaveBeenCalledWith(coords)
    expect((await pushLocation(coords, 105_000)).sent).toBe(false)
    expect(sendLocations).toHaveBeenCalledTimes(1)
    await pushLocation(coords, 111_000)
    expect(sendLocations).toHaveBeenCalledTimes(2)
  })

  it('drops finished trips and stops once none is left', async () => {
    Location.hasStartedLocationUpdatesAsync.mockResolvedValue(true)
    await startTracking(['a1'])
    sendLocations.mockResolvedValueOnce(batch({}))
    await pushLocation(coords, 200_000)
    expect(SecureStore.__store.has('vmarket.trackingAssignments')).toBe(false)
    expect(Location.stopLocationUpdatesAsync).toHaveBeenCalledWith('vmarket-shipper-location')
    Location.hasStartedLocationUpdatesAsync.mockResolvedValue(false)
  })

  it('ignores the server rate limit but reports other errors', async () => {
    await startTracking(['a1'])
    sendLocations.mockRejectedValueOnce(apiError(429, 'PING_TOO_FREQUENT'))
    expect((await pushLocation(coords, 300_000)).error).toBeUndefined()
    sendLocations.mockRejectedValueOnce(apiError(500, 'BOOM'))
    expect((await pushLocation(coords, 320_000)).error).toBeTruthy()
  })

  it('does nothing after tracking stopped', async () => {
    await startTracking(['a1'])
    await stopTracking()
    expect((await pushLocation(coords, 400_000)).sent).toBe(false)
    expect(sendLocations).not.toHaveBeenCalled()
  })
})

describe('review PR 69: stop collecting location when access is gone', () => {
  it.each([
    [403, 'SHIPPER_INACTIVE'],
    [409, 'GPS_SOURCE_CONFLICT'],
  ])('keeps a trip returned as %s %s stopped across tracking restarts', async (status, code) => {
    await startTracking(['a1'])
    if (status === 403) sendLocations.mockRejectedValueOnce(apiError(status, code))
    else sendLocations.mockResolvedValueOnce(batch({ a1: code }))
    expect((await pushLocation(coords, 500_000)).stopped).toBe(true)

    expect(await startTracking(['a1'])).toBe('revoked')
    expect(SecureStore.__store.has('vmarket.trackingAssignments')).toBe(false)
    expect(Location.startLocationUpdatesAsync).not.toHaveBeenCalled()

    expect(await startTracking([])).toBe('off')
    expect(await startTracking(['a1'])).toBe('foreground')
  })

  it('drops a trip on 403 and stops the background task once no trip is left', async () => {
    Location.hasStartedLocationUpdatesAsync.mockResolvedValue(true)
    await startTracking(['a1', 'a2'])
    sendLocations.mockResolvedValueOnce(batch({ a1: 'FORBIDDEN', a2: 'OK' }))
    const first = await pushLocation(coords, 500_000)
    expect(first.stopped).toBeUndefined()
    expect(JSON.parse(SecureStore.__store.get('vmarket.trackingAssignments'))).toEqual(['a2'])
    expect(Location.stopLocationUpdatesAsync).not.toHaveBeenCalled()

    sendLocations.mockRejectedValue(apiError(403, 'FORBIDDEN'))
    const second = await pushLocation(coords, 520_000)
    expect(second).toMatchObject({ stopped: true })
    expect(SecureStore.__store.has('vmarket.trackingAssignments')).toBe(false)
    expect(Location.stopLocationUpdatesAsync).toHaveBeenCalledWith('vmarket-shipper-location')
    Location.hasStartedLocationUpdatesAsync.mockResolvedValue(false)
  })

  it('stops tracking whenever the session ends, whatever the reason', async () => {
    Location.hasStartedLocationUpdatesAsync.mockResolvedValue(true)
    await startTracking(['a1'])
    await signOutLocally()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(SecureStore.__store.has('vmarket.trackingAssignments')).toBe(false)
    expect(Location.stopLocationUpdatesAsync).toHaveBeenCalledWith('vmarket-shipper-location')
    Location.hasStartedLocationUpdatesAsync.mockResolvedValue(false)
  })

  it('ignores a location response that arrives after tracking has stopped', async () => {
    await startTracking(['a1'])
    let respond
    let requestSent
    const sent = new Promise((resolve) => {
      requestSent = resolve
    })
    sendLocations.mockImplementationOnce(() => {
      requestSent()
      return new Promise((resolve) => {
        respond = resolve
      })
    })
    const sending = pushLocation(coords, 560_000)
    await sent
    await stopTracking()

    respond(batch({ a1: 'OK' }))
    expect(await sending).toEqual({ sent: false })
    expect(SecureStore.__store.has('vmarket.lastLocationSentAt')).toBe(false)
  })

  it('reports device location services that are switched off', async () => {
    Location.hasServicesEnabledAsync.mockResolvedValueOnce(false)
    expect(await startTracking(['a1'])).toBe('servicesOff')
  })

  it('asks for background permission only once', async () => {
    await startTracking(['a1'])
    await startTracking(['a1', 'a2'])
    expect(Location.requestBackgroundPermissionsAsync).toHaveBeenCalledTimes(1)
    expect(Location.getBackgroundPermissionsAsync).toHaveBeenCalledTimes(1)
  })

  it('records when the server last accepted a point', async () => {
    await startTracking(['a1'])
    await pushLocation(coords, 600_000)
    expect(SecureStore.__store.get('vmarket.lastLocationSentAt')).toBe('600000')
  })
})
