import { routeById, stopById, stopName } from '../data'
import type { Journey, Lang } from '../lib/engine'

const W = 640
const H = 340
const PAD = 58

/** A schematic map of one journey drawn as SVG: no map tiles, works offline. */
export function JourneyMap({ journey, lang, fromId, toId }: { journey: Journey; lang: Lang; fromId: string; toId: string }) {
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

  const labelled = Array.from(new Set([fromId, toId, ...journey.stopIds]))

  return (
    <div className="overflow-hidden rounded-[var(--radius-md)] border border-line bg-well">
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
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line bg-panel px-4 py-2.5 text-xs text-body">
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-5 bg-[#7F9588]" aria-hidden />Walk (estimated)</span>
        <span className="inline-flex items-center gap-2"><span className="h-1.5 w-5 rounded-full bg-pine" aria-hidden />Bus route</span>
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-5 border-t-2 border-dashed border-[#C99A2E]" aria-hidden />Auto (estimated)</span>
      </div>
    </div>
  )
}
