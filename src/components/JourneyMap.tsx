import { useEffect, useRef, useState } from 'react'
import { routeById, stopById, stopName } from '../data'
import type { Journey, Lang } from '../lib/engine'

const W = 640
const H = 340
const PAD = 58

type LeafletGlobal = {
  map: (el: HTMLElement, opts?: Record<string, unknown>) => {
    remove: () => void
    fitBounds: (b: unknown, opts?: Record<string, unknown>) => void
    setView: (c: [number, number], z: number) => void
  }
  tileLayer: (url: string, opts?: Record<string, unknown>) => { addTo: (m: unknown) => unknown }
  polyline: (pts: [number, number][], opts?: Record<string, unknown>) => { addTo: (m: unknown) => unknown }
  circleMarker: (pt: [number, number], opts?: Record<string, unknown>) => {
    addTo: (m: unknown) => { bindPopup: (html: string) => unknown }
  }
  latLngBounds: (pts: [number, number][]) => unknown
}

function loadLeaflet(): Promise<LeafletGlobal | null> {
  if (typeof window === 'undefined') return Promise.resolve(null)
  const w = window as unknown as { L?: LeafletGlobal }
  if (w.L) return Promise.resolve(w.L)
  return new Promise((resolve) => {
    if (!document.getElementById('leaflet-css')) {
      const css = document.createElement('link')
      css.id = 'leaflet-css'
      css.rel = 'stylesheet'
      css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
      document.head.appendChild(css)
    }
    const existing = document.getElementById('leaflet-js') as HTMLScriptElement | null
    if (existing) {
      existing.addEventListener('load', () => resolve((window as unknown as { L?: LeafletGlobal }).L ?? null))
      existing.addEventListener('error', () => resolve(null))
      return
    }
    const script = document.createElement('script')
    script.id = 'leaflet-js'
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
    script.async = true
    script.onload = () => resolve((window as unknown as { L?: LeafletGlobal }).L ?? null)
    script.onerror = () => resolve(null)
    document.body.appendChild(script)
  })
}

/** Interactive Leaflet/OpenStreetMap map with an offline schematic SVG fallback. */
export function JourneyMap({ journey, lang, fromId, toId }: { journey: Journey; lang: Lang; fromId: string; toId: string }) {
  const [mode, setMode] = useState<'osm' | 'schematic'>('osm')
  const [mapReady, setMapReady] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  type Chain = { color: string; dashed: boolean; ids: string[] }
  const chains: Chain[] = []
  for (const leg of journey.legs) {
    if (leg.mode === 'bus') {
      const route = routeById.get(leg.routeId)
      if (!route) continue
      const bi = route.stops.findIndex((s) => s.stopId === leg.boardId)
      const ai = route.stops.findIndex((s) => s.stopId === leg.alightId)
      if (bi < 0 || ai < 0) continue
      chains.push({ color: route.color, dashed: false, ids: route.stops.slice(bi, ai + 1).map((s) => s.stopId) })
    } else {
      chains.push({ color: leg.mode === 'auto' ? '#C99A2E' : '#7F9588', dashed: true, ids: [leg.fromId, leg.toId] })
    }
  }

  const allIds = Array.from(new Set([fromId, toId, ...chains.flatMap((c) => c.ids)]))
  const pts = allIds
    .map((id) => stopById.get(id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
  const labelled = Array.from(new Set([fromId, toId, ...journey.stopIds]))

  useEffect(() => {
    if (mode !== 'osm' || !containerRef.current) return
    let cancelled = false
    let mapInstance: ReturnType<LeafletGlobal['map']> | null = null
    setMapReady(false)

    loadLeaflet().then((L) => {
      if (cancelled || !containerRef.current || !L || pts.length === 0) {
        if (!cancelled && !L) setMode('schematic')
        return
      }
      mapInstance = L.map(containerRef.current, { scrollWheelZoom: false, zoomControl: true })
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(mapInstance)

      const latlngs: [number, number][] = []
      for (const c of chains) {
        const linePts = c.ids
          .map((id) => stopById.get(id))
          .filter((s): s is NonNullable<typeof s> => Boolean(s))
          .map((s) => [s.lat, s.lng] as [number, number])
        if (linePts.length < 2) continue
        latlngs.push(...linePts)
        L.polyline(linePts, {
          color: c.color,
          weight: c.dashed ? 4 : 6,
          opacity: c.dashed ? 0.85 : 0.95,
          dashArray: c.dashed ? '8 8' : undefined,
        }).addTo(mapInstance)
      }

      for (const id of allIds) {
        const st = stopById.get(id)
        if (!st) continue
        const isEnd = id === fromId || id === toId
        const isKey = labelled.includes(id)
        latlngs.push([st.lat, st.lng])
        L.circleMarker([st.lat, st.lng], {
          radius: isEnd ? 8 : isKey ? 6 : 4,
          color: isEnd ? '#153B2C' : '#245B45',
          weight: 2.5,
          fillColor: id === fromId ? '#245B45' : id === toId ? '#C99A2E' : '#FFFFFF',
          fillOpacity: 1,
        })
          .addTo(mapInstance)
          .bindPopup(`<strong>${stopName(id, lang)}</strong><br/>Wheelchair: ${st.wheelchair}`)
      }

      if (latlngs.length >= 2) {
        mapInstance.fitBounds(L.latLngBounds(latlngs), { padding: [36, 36] })
      } else if (latlngs.length === 1) {
        mapInstance.setView(latlngs[0], 14)
      }
      setMapReady(true)
    })

    return () => {
      cancelled = true
      mapInstance?.remove()
    }
  }, [mode, journey.id, fromId, toId, lang])

  // Schematic SVG fallback projection
  const lats = pts.map((p) => p.lat)
  const lngs = pts.map((p) => p.lng)
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const minLng = Math.min(...lngs)
  const maxLng = Math.max(...lngs)
  const latSpan = Math.max(0.004, maxLat - minLat)
  const lngSpan = Math.max(0.004, maxLng - minLng)
  const xy = (id: string) => {
    const st = stopById.get(id)
    if (!st) return { x: W / 2, y: H / 2 }
    return {
      x: PAD + ((st.lng - minLng) / lngSpan) * (W - PAD * 2),
      y: PAD + ((maxLat - st.lat) / latSpan) * (H - PAD * 2),
    }
  }

  return (
    <div className="overflow-hidden rounded-[var(--radius-md)] border border-line bg-well">
      <div className="flex items-center justify-between border-b border-line bg-panel px-4 py-2 text-xs text-body">
        <span>{mode === 'osm' ? 'Interactive OpenStreetMap (Leaflet)' : 'Offline schematic map'}</span>
        <button
          type="button"
          onClick={() => setMode(mode === 'osm' ? 'schematic' : 'osm')}
          className="rounded-full border border-line-strong px-2.5 py-0.5 font-medium text-pine hover:bg-well"
        >
          {mode === 'osm' ? 'Switch to schematic' : 'Switch to OSM map'}
        </button>
      </div>
      {mode === 'osm' ? (
        <div className="relative h-[320px] w-full bg-well">
          <div ref={containerRef} className="h-full w-full" aria-label={`Interactive OpenStreetMap journey from ${stopName(fromId, lang)} to ${stopName(toId, lang)}`} />
          {!mapReady && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-well/80 text-xs text-body">
              Loading OpenStreetMap tiles…
            </div>
          )}
        </div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Schematic journey map from ${stopName(fromId, lang)} to ${stopName(toId, lang)}`}>
          <defs>
            <pattern id="mapgrid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M32 0H0V32" fill="none" stroke="#D6E4DA" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width={W} height={H} fill="url(#mapgrid)" />
          {chains.map((c, i) => (
            <polyline
              key={i}
              points={c.ids.map((id) => { const p = xy(id); return `${p.x},${p.y}` }).join(' ')}
              fill="none"
              stroke={c.color}
              strokeWidth={c.dashed ? 3 : 6}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={c.dashed ? '7 7' : undefined}
              opacity={c.dashed ? 0.85 : 1}
            />
          ))}
          {allIds.map((id) => {
            const p = xy(id)
            const isKey = labelled.includes(id)
            return <circle key={id} cx={p.x} cy={p.y} r={isKey ? 6.5 : 3.5} fill={isKey ? '#FFFFFF' : '#245B45'} stroke="#245B45" strokeWidth={isKey ? 2.5 : 0} />
          })}
          {labelled.map((id, i) => {
            const p = xy(id)
            const isEnd = id === fromId || id === toId
            const anchor = p.x < W * 0.22 ? 'start' : p.x > W * 0.78 ? 'end' : 'middle'
            const dy = i % 2 === 0 ? -12 : 20
            return (
              <text key={id} x={p.x} y={p.y + dy} textAnchor={anchor} fontSize={isEnd ? 13 : 11.5} fontWeight={isEnd ? 700 : 500} fill="#202B25" stroke="#E8F0E9" strokeWidth={3} paintOrder="stroke">
                {stopName(id, lang)}
              </text>
            )
          })}
        </svg>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line bg-panel px-4 py-2.5 text-xs text-body">
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-5 bg-[#7F9588]" aria-hidden />Walk (estimated)</span>
        <span className="inline-flex items-center gap-2"><span className="h-1.5 w-5 rounded-full bg-pine" aria-hidden />Bus route (stop-to-stop)</span>
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-5 border-t-2 border-dashed border-[#C99A2E]" aria-hidden />Auto (estimated)</span>
        <span className="ml-auto text-[11px] text-faint">Polylines connect stop coordinates; road-level GTFS shapes pending.</span>
      </div>
    </div>
  )
}
