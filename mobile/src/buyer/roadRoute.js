// Ban sao cua frontend/src/utils/roadRoute.js cho app (URL OSRM lay tu EXPO_PUBLIC_OSRM_URL).
// Duong di theo duong bo that (OSRM, du lieu OpenStreetMap - cung nguon voi ban do) thay cho viec
// noi thang cac diem GPS tho: GPS dien thoai lech vai chuc met nen duong noi thang di "xa quang",
// cat ngang nha cua, khong giong Google Maps.
//  - matchTrail: "bam duong" cac diem da di (OSRM map matching).
//  - roadRoute: duong du kien tu shipper toi diem giao.
// Loi / qua han -> tra null, ban do ve duong tho nhu cu.

export const OSRM_URL = (
  process.env.EXPO_PUBLIC_OSRM_URL || 'https://router.project-osrm.org'
).replace(/\/+$/, '')
const TIMEOUT_MS = 8000
// Toi da 100 diem moi lan match (gioi han cua OSRM); diem cach nhau it nhat MIN_GAP_M.
export const MAX_MATCH_POINTS = 100
const MIN_GAP_M = 15

const valid = (p) => (p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) ? p : null)

/** Khoang cach xap xi (met) giua hai diem {latitude, longitude}. */
export function distanceMeters(a, b) {
  const rad = Math.PI / 180
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad)
  const y = (b.latitude - a.latitude) * rad
  return Math.sqrt(x * x + y * y) * 6371000
}

/** Bo diem trung / sat nhau va chi giu toi da MAX_MATCH_POINTS diem gan nhat. */
export function thinTrail(points) {
  const kept = []
  for (const point of points.map(valid).filter(Boolean)) {
    const last = kept[kept.length - 1]
    if (!last || distanceMeters(last, point) >= MIN_GAP_M) kept.push(point)
  }
  return kept.slice(-MAX_MATCH_POINTS)
}

const lngLat = (p) => `${p.longitude.toFixed(6)},${p.latitude.toFixed(6)}`
const toPoints = (coordinates) =>
  (coordinates || []).map(([longitude, latitude]) => ({ latitude, longitude }))

async function getJson(url, fetchImpl) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null
  try {
    const response = await fetchImpl(url, controller ? { signal: controller.signal } : undefined)
    if (!response.ok) return null
    const data = await response.json()
    return data?.code === 'Ok' ? data : null
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** Duong da di bam theo duong bo: [{latitude, longitude}] hoac null. */
export async function matchTrail(points, { base = OSRM_URL, fetchImpl = fetch } = {}) {
  const trail = thinTrail(points)
  if (trail.length < 2) return null
  const coords = trail.map(lngLat).join(';')
  const radiuses = trail.map(() => 40).join(';')
  const data = await getJson(
    `${base}/match/v1/driving/${coords}?overview=full&geometries=geojson&tidy=true&radiuses=${radiuses}`,
    fetchImpl,
  )
  const geometry = (data?.matchings || []).flatMap((m) => toPoints(m.geometry?.coordinates))
  return geometry.length > 1 ? geometry : null
}

/** Duong du kien theo duong bo tu `from` toi `to`: {points, distance (m), duration (s)} hoac null. */
export async function roadRoute(from, to, { base = OSRM_URL, fetchImpl = fetch } = {}) {
  if (!valid(from) || !valid(to)) return null
  const data = await getJson(
    `${base}/route/v1/driving/${lngLat(from)};${lngLat(to)}?overview=full&geometries=geojson`,
    fetchImpl,
  )
  const route = data?.routes?.[0]
  const points = toPoints(route?.geometry?.coordinates)
  return points.length > 1 ? { points, distance: route.distance, duration: route.duration } : null
}
