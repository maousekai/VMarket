import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './delivery.css'
import { distanceMeters, matchTrail, roadRoute } from '../utils/roadRoute'

// Trung tam mac dinh khi chua co diem GPS nao (Da Nang).
const DEFAULT_CENTER = [16.0544, 108.2022]
const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'

const toLatLng = (point) =>
  point && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    ? [point.latitude, point.longitude]
    : null

// Tinh lai duong bam duong khi co them it nhat MATCH_EVERY diem; duong du kien khi shipper di
// them REROUTE_M met (tranh goi OSRM moi diem GPS).
const MATCH_EVERY = 3
const REROUTE_M = 40

/**
 * Ban do Leaflet + OpenStreetMap: duong da di bam theo duong bo (OSRM), duong du kien toi diem giao
 * (net dut) va vi tri shipper hien tai.
 * Dung circleMarker (ve bang SVG) de khong phu thuoc anh marker mac dinh cua Leaflet.
 */
export default function DeliveryMap({
  position,
  route = [],
  destination = null,
  label = 'Bản đồ vị trí shipper',
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const layersRef = useRef(null)
  const followRef = useRef(true)
  const [matched, setMatched] = useState(null)
  const [planned, setPlanned] = useState(null)
  const matchedCountRef = useRef(0)
  const plannedFromRef = useRef(null)

  useEffect(() => {
    const map = L.map(containerRef.current, { zoomControl: true, attributionControl: true })
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map)
    map.setView(DEFAULT_CENTER, 13)
    // Nguoi dung tu keo ban do thi ngung tu bam theo shipper.
    map.on('dragstart', () => {
      followRef.current = false
    })
    layersRef.current = {
      path: L.polyline([], { color: '#0670ce', weight: 4, opacity: 0.7 }).addTo(map),
      planned: L.polyline([], {
        color: '#0670ce',
        weight: 4,
        opacity: 0.6,
        dashArray: '6 8',
      }).addTo(map),
      marker: null,
      destination: null,
    }
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layers = layersRef.current
    if (!map || !layers) return
    const raw = route.map(toLatLng).filter(Boolean)
    const current = toLatLng(position)
    if (current && !raw.some(([a, b]) => a === current[0] && b === current[1])) raw.push(current)
    // Uu tien duong da bam theo duong bo; chua co (hoac OSRM loi) thi ve duong tho.
    const points = matched ? matched.map(toLatLng) : raw
    if (matched && current) points.push(current)
    layers.path.setLatLngs(points)
    if (current) {
      if (!layers.marker) {
        layers.marker = L.circleMarker(current, {
          radius: 9,
          color: '#fff',
          weight: 3,
          fillColor: '#f97316',
          fillOpacity: 1,
        })
          .bindTooltip('Shipper')
          .addTo(map)
      } else {
        layers.marker.setLatLng(current)
      }
      if (followRef.current) map.setView(current, Math.max(map.getZoom(), 15))
    } else if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [24, 24] })
    }
  }, [position, route, matched])

  // Bam duong cho hanh trinh da di (OSRM map matching).
  const trail = [...route, ...(toLatLng(position) ? [position] : [])]
  const trailCount = trail.length
  useEffect(() => {
    if (trailCount < 2 || Math.abs(trailCount - matchedCountRef.current) < MATCH_EVERY) return
    matchedCountRef.current = trailCount
    let current = true
    matchTrail(trail).then((points) => current && points && setMatched(points))
    return () => {
      current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trailCount])

  // Duong du kien theo duong bo tu shipper toi diem giao.
  const plannedKey = [toLatLng(position), toLatLng(destination)].map((p) => p?.join(',')).join('|')
  useEffect(() => {
    if (!toLatLng(position) || !toLatLng(destination)) {
      setPlanned(null)
      return undefined
    }
    const from = plannedFromRef.current
    if (from && distanceMeters(from, position) < REROUTE_M && planned) return undefined
    plannedFromRef.current = position
    let current = true
    roadRoute(position, destination).then((result) => current && setPlanned(result))
    return () => {
      current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plannedKey])

  useEffect(() => {
    layersRef.current?.planned.setLatLngs(planned ? planned.points.map(toLatLng) : [])
  }, [planned])

  // Marker diem giao (review PR 68, muc 4.10): toa do nguoi mua chon khi luu dia chi.
  const destinationPoint = toLatLng(destination)
  const destinationKey = destinationPoint ? destinationPoint.join(',') : ''
  useEffect(() => {
    const map = mapRef.current
    const layers = layersRef.current
    if (!map || !layers) return
    const point = destinationKey ? destinationKey.split(',').map(Number) : null
    if (!point) {
      layers.destination?.remove()
      layers.destination = null
      return
    }
    if (!layers.destination) {
      layers.destination = L.circleMarker(point, {
        radius: 8,
        color: '#fff',
        weight: 3,
        fillColor: '#15803d',
        fillOpacity: 1,
      })
        .bindTooltip('Điểm giao')
        .addTo(map)
    } else layers.destination.setLatLng(point)
    if (!toLatLng(position)) map.setView(point, Math.max(map.getZoom(), 14))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destinationKey])

  return (
    <div className="delivery-map" role="region" aria-label={label}>
      <div ref={containerRef} className="delivery-map__canvas" />
      {planned && (
        <p className="delivery-map__eta" role="status">
          Còn khoảng {Math.max(1, Math.round(planned.duration / 60))} phút ·{' '}
          {(planned.distance / 1000).toFixed(1)} km theo đường đi
        </p>
      )}
      <button
        type="button"
        className="delivery-map__recenter"
        onClick={() => {
          followRef.current = true
          const current = toLatLng(position)
          if (current) mapRef.current?.setView(current, Math.max(mapRef.current.getZoom(), 15))
        }}
        disabled={!toLatLng(position)}
      >
        Về vị trí shipper
      </button>
    </div>
  )
}
