import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { Eye, Layers, RotateCcw } from 'lucide-react'
import type { OptimizationPlan, RegionPayload } from '@/lib/types'
import { getBedStatus } from '@/lib/shelterStatus'
import { StreetViewModal } from '@/components/StreetViewModal'
import {
  getSavedMapLayer,
  MAP_CENTER,
  MAP_LAYER_LIST,
  MAP_DEFAULT_ZOOM,
  OSM_TILE_LAYER_OPTIONS,
  saveMapLayer,
  TILE_PROVIDERS,
  type MapTileProviderId,
} from '@/lib/mapConfig'
import { formatNumber } from '@/lib/utils'

interface EvacuationMapProps {
  region: RegionPayload
  plan: OptimizationPlan
  closedRoadIds: string[]
  floodedRoadIds: string[]
  selectedRouteId: string | null
  onCycleRoadStatus: (roadId: string) => void
  onSelectRoute: (routeId: string | null) => void
  minHeight?: number | string
  compact?: boolean
}

const VULN_COLORS = {
  critical: '#ef4444',
  high: '#f97316',
  moderate: '#eab308',
}

/** Escape untrusted/user-supplied strings before interpolating into Leaflet popup/tooltip HTML. */
function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function EvacuationMap({
  region,
  plan,
  closedRoadIds,
  floodedRoadIds,
  selectedRouteId,
  onCycleRoadStatus,
  onSelectRoute,
  minHeight = 460,
  compact = false,
}: EvacuationMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const layersRef = useRef<{
    track: L.LayerGroup
    hazards: L.LayerGroup
    roads: L.LayerGroup
    routes: L.LayerGroup
    nodes: L.LayerGroup
  } | null>(null)

  const [baseStyle, setBaseStyle] = useState<MapTileProviderId>(() => getSavedMapLayer())
  const [tileWarning, setTileWarning] = useState<string | null>(null)
  const [streetViewTarget, setStreetViewTarget] = useState<{ lat: number; lng: number; label: string } | null>(null)
  const [showHazards, setShowHazards] = useState(true)
  const [showTrack, setShowTrack] = useState(true)
  const [showRoads, setShowRoads] = useState(true)
  const [showRoutes, setShowRoutes] = useState(true)

  // Keep latest callbacks in ref so Leaflet click handlers never go stale
  const callbacksRef = useRef({ onCycleRoadStatus, onSelectRoute })
  useEffect(() => {
    callbacksRef.current = { onCycleRoadStatus, onSelectRoute }
  }, [onCycleRoadStatus, onSelectRoute])

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      center: MAP_CENTER,
      zoom: MAP_DEFAULT_ZOOM,
      zoomControl: false,
      preferCanvas: false,
    })
    L.control.zoom({ position: 'bottomright' }).addTo(map)
    const routesPane = map.createPane('evacRoutesPane')
    routesPane.style.zIndex = '620'

    layersRef.current = {
      hazards: L.layerGroup().addTo(map),
      track: L.layerGroup().addTo(map),
      roads: L.layerGroup().addTo(map),
      routes: L.layerGroup().addTo(map),
      nodes: L.layerGroup().addTo(map),
    }
    mapRef.current = map

    map.on('click', () => {
      callbacksRef.current.onSelectRoute(null)
    })

    // Keep map properly sized across responsive viewport/sidebar transitions
    const resizeObs = new ResizeObserver(() => {
      map.invalidateSize()
    })
    resizeObs.observe(containerRef.current)
    setTimeout(() => map.invalidateSize(), 150)

    return () => {
      resizeObs.disconnect()
      map.remove()
      mapRef.current = null
      layersRef.current = null
    }
  }, [])

  // Swap tile layer
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current)
    }
    const provider = TILE_PROVIDERS[baseStyle]
    const layer = L.tileLayer(provider.url, {
      attribution: provider.attribution,
      maxZoom: provider.maxZoom,
      maxNativeZoom: provider.maxNativeZoom,
      ...OSM_TILE_LAYER_OPTIONS,
    })
    let failedCount = 0
    layer.on('tileerror', () => {
      failedCount += 1
      if (failedCount >= 8 && baseStyle !== 'osm') {
        setTileWarning(`${provider.label} unavailable — temporarily showing Standard Street (OSM).`)
        setBaseStyle('osm')
      } else if (failedCount === 2) {
        setTileWarning(`${provider.label}: some tiles slow to load (retrying).`)
      }
    })
    layer.on('load', () => {
      if (failedCount === 0) setTileWarning(null)
    })
    tileLayerRef.current = layer.addTo(map)
    tileLayerRef.current.bringToBack()
  }, [baseStyle])

  // Render hazard polygons & cyclone track
  useEffect(() => {
    const layers = layersRef.current
    if (!layers) return
    layers.hazards.clearLayers()
    layers.track.clearLayers()

    if (showHazards) {
      for (const hz of region.hazard_zones) {
        const isCrit = hz.severity === 'critical'
        L.polygon(hz.coords, {
          color: isCrit ? '#ef4444' : '#f97316',
          weight: 1.5,
          dashArray: '5 5',
          fillColor: isCrit ? '#ef4444' : '#f97316',
          fillOpacity: isCrit ? 0.17 : 0.11,
        })
          .bindTooltip(`<strong>${escapeHtml(hz.name)}</strong><br/>Surge risk: ${escapeHtml(hz.severity.toUpperCase())}`, {
            className: 'cg-tooltip',
            sticky: true,
          })
          .addTo(layers.hazards)
      }
    }

    if (showTrack) {
      const pts: [number, number][] = region.cyclone_track.map((p) => [p.lat, p.lng])
      L.polyline(pts, {
        color: '#a78bfa',
        weight: 2.5,
        dashArray: '8 6',
        opacity: 0.8,
      }).addTo(layers.track)

      for (const pt of region.cyclone_track) {
        const isNow = pt.label === 'Now'
        L.circle([pt.lat, pt.lng], {
          radius: pt.radius_km * 1000,
          color: isNow ? '#c084fc' : '#818cf8',
          weight: isNow ? 2 : 1,
          fillColor: '#7c3aed',
          fillOpacity: isNow ? 0.14 : 0.04,
          dashArray: isNow ? undefined : '4 4',
          interactive: false,
        }).addTo(layers.track)

        L.circleMarker([pt.lat, pt.lng], {
          radius: isNow ? 7 : 4,
          color: '#ffffff',
          weight: isNow ? 2 : 1,
          fillColor: isNow ? '#a855f7' : '#6366f1',
          fillOpacity: 1,
        })
          .bindTooltip(
            `<strong>${escapeHtml(pt.label)}</strong><br/>Wind: ${pt.wind_kmh} km/h · Core ${pt.radius_km} km`,
            { className: 'cg-tooltip', direction: 'top' },
          )
          .addTo(layers.track)
      }
    }
  }, [region, showHazards, showTrack])

  // Render clickable road network + optimized routes + markers
  useEffect(() => {
    const layers = layersRef.current
    if (!layers) return
    layers.roads.clearLayers()
    layers.routes.clearLayers()
    layers.nodes.clearLayers()

    const closedSet = new Set(closedRoadIds)
    const floodedSet = new Set(floodedRoadIds)

    if (showRoads) {
      for (const road of region.roads) {
        const isClosed = closedSet.has(road.id)
        const isFlooded = floodedSet.has(road.id)

        const color = isClosed
          ? '#991b1b' // dark crimson red
          : isFlooded
            ? '#c2410c' // burnt orange
            : '#047857' // dark emerald green (available on terrain)
        const weight = isClosed ? 5.5 : isFlooded ? 4.5 : road.is_bridge ? 4 : 3.2
        const dashArray = isClosed ? '8 6' : isFlooded ? '6 5' : undefined

        // Invisible wider hit target makes clicking segments effortless
        const hitLine = L.polyline(road.coords, {
          color: 'transparent',
          weight: 14,
          opacity: 0,
        })

        const visLine = L.polyline(road.coords, {
          color,
          weight,
          opacity: isClosed ? 0.95 : isFlooded ? 0.9 : 0.6,
          dashArray,
          interactive: false,
        })

        const statusLabel = isClosed ? 'CLOSED' : isFlooded ? 'FLOODED' : 'OPEN'
        const badgeColor = isClosed ? '#ef4444' : isFlooded ? '#f59e0b' : '#22c55e'

        hitLine
          .bindTooltip(
            `<div>
              <strong>${escapeHtml(road.name)}</strong>${road.is_bridge ? ' <span style="color:#38bdf8">[Bridge]</span>' : ''}<br/>
              <span style="color:${badgeColor};font-weight:600">${statusLabel}</span> · ${road.distance_km} km · ${road.travel_min} min<br/>
              <span style="color:#94a3b8;font-size:10px">Click to cycle: Open → Flooded → Closed</span>
            </div>`,
            { className: 'cg-tooltip', sticky: true },
          )
          .on('click', (e) => {
            L.DomEvent.stopPropagation(e)
            callbacksRef.current.onCycleRoadStatus(road.id)
          })

        visLine.addTo(layers.roads)
        hitLine.addTo(layers.roads)

        if (isClosed) {
          const mid = road.coords[Math.floor(road.coords.length / 2)]
          L.marker(mid, {
            interactive: false,
            icon: L.divIcon({
              className: '',
              html: `<div style="width:20px;height:20px;border-radius:9999px;background:#7f1d1d;border:2px solid #ef4444;color:#fecaca;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.6)">✕</div>`,
              iconSize: [20, 20],
              iconAnchor: [10, 10],
            }),
          }).addTo(layers.roads)
        }
      }
    }

    if (showRoutes) {
      for (const route of plan.assignments) {
        const isSelected = selectedRouteId === route.id
        const dimmed = selectedRouteId !== null && !isSelected
        const lineColor = route.uses_flooded
          ? '#c2410c'
          : '#047857'
        const weight = isSelected ? 6.5 : Math.max(3.5, Math.min(5.5, route.evacuees / 240))

        L.polyline(route.polyline, {
          pane: 'evacRoutesPane',
          color: '#ffffff',
          weight: weight + 3,
          opacity: dimmed ? 0.16 : 0.82,
          interactive: false,
        }).addTo(layers.routes)

        L.polyline(route.polyline, {
          pane: 'evacRoutesPane',
          color: lineColor,
          weight,
          opacity: dimmed ? 0.25 : isSelected ? 1 : 0.98,
          lineCap: 'round',
          lineJoin: 'round',
        })
          .bindTooltip(
            `<div>
              <strong>${escapeHtml(route.village_name)} → ${escapeHtml(route.shelter_name)}</strong><br/>
              ${formatNumber(route.evacuees)} evacuees · ${route.distance_km} km · ${route.travel_min} min
              ${route.uses_flooded ? '<br/><span style="color:#fbbf24">⚠ Uses flooded segment</span>' : ''}
            </div>`,
            { className: 'cg-tooltip', sticky: true },
          )
          .on('click', (e) => {
            L.DomEvent.stopPropagation(e)
            callbacksRef.current.onSelectRoute(isSelected ? null : route.id)
          })
          .addTo(layers.routes)
      }
    }

    // Shelter markers (distinct square shield badge with live % occupancy)
    const utilMap = new Map(plan.shelter_utilization.map((u) => [u.shelter_id, u]))
    for (const s of region.shelters) {
      const u = utilMap.get(s.id)
      const totalCap = u?.capacity ?? s.capacity
      const occupied = u?.total_occupancy ?? s.current_occupancy
      const bed = getBedStatus({ totalBeds: totalCap, occupiedBeds: occupied })
      const pct = bed.occupancyPct
      const remaining = bed.availableBeds
      const assignedVillages = u?.sources ?? []
      const bg = bed.hex

      const icon = L.divIcon({
        className: '',
        html: `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:7px;background:#0f172a;border:2px solid ${bg};box-shadow:0 3px 10px rgba(0,0,0,0.6);color:${bg};font-weight:700;font-size:12px">
          S
          <span style="position:absolute;top:-7px;right:-11px;background:${bg};color:#030712;font-size:9px;font-weight:700;padding:0 4px;border-radius:9999px;line-height:13px">${bed.status === 'UNAVAILABLE' ? 'OFF' : `${Math.round(pct)}%`}</span>
        </div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      })

      const villagesHtml =
        assignedVillages.length > 0
          ? assignedVillages
              .map(
                (src) =>
                  `<div style="display:flex;justify-content:space-between;font-size:10px;padding:2px 0;border-bottom:1px solid #1e293b">
                    <span style="color:#e2e8f0">${escapeHtml(src.village_name)}</span>
                    <strong style="color:#38bdf8">+${formatNumber(src.count)}</strong>
                  </div>`,
              )
              .join('')
          : '<div style="font-size:10px;color:#64748b;font-style:italic">No incoming villages assigned</div>'

      L.marker([s.lat, s.lng], { icon })
        .bindPopup(
          `<div style="min-width:220px">
            <div style="font-weight:700;font-size:13px;margin-bottom:2px;color:#f8fafc">${escapeHtml(s.name)}</div>
            <div style="color:#94a3b8;font-size:10px;margin-bottom:8px">${escapeHtml(s.type)} · Elev. ${s.elevation_m}m · Demo Data</div>
            <div style="display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:11px;margin-bottom:8px">
              <span style="color:#94a3b8">Total capacity:</span>
              <strong style="text-align:right;color:#f8fafc">${formatNumber(totalCap)} beds</strong>
              <span style="color:#94a3b8">Occupied capacity:</span>
              <strong style="text-align:right;color:${bg}">${formatNumber(occupied)} (${pct}%)</strong>
              <span style="color:#94a3b8">Remaining capacity:</span>
              <strong style="text-align:right;color:#6ee7b7">${formatNumber(remaining)} beds</strong>
            </div>
            <div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#94a3b8;margin-bottom:3px">Assigned Villages (${assignedVillages.length})</div>
            <div style="margin-bottom:7px">${villagesHtml}</div>
            <div style="display:flex;gap:4px;flex-wrap:wrap;font-size:10px">
              ${s.has_medical ? '<span style="background:#064e3b;color:#6ee7b7;padding:1px 6px;border-radius:99px">Medical</span>' : ''}
              ${s.has_generator ? '<span style="background:#1e3a8a;color:#93c5fd;padding:1px 6px;border-radius:99px">Power</span>' : ''}
              ${s.has_water_plant ? '<span style="background:#164e63;color:#67e8f9;padding:1px 6px;border-radius:99px">Water</span>' : ''}
            </div>
          </div>`,
        )
        .addTo(layers.nodes)
    }

    // Village markers (distinct risk-colored circles with pulse for critical/unserved)
    const unservedMap = new Map(plan.unserved_villages.map((u) => [u.village_id, u]))
    const assignmentsByVillage = new Map<string, typeof plan.assignments>()
    for (const a of plan.assignments) {
      const list = assignmentsByVillage.get(a.village_id) ?? []
      list.push(a)
      assignmentsByVillage.set(a.village_id, list)
    }

    for (const v of region.villages) {
      const col = VULN_COLORS[v.vulnerability]
      const unserved = unservedMap.get(v.id)
      const vRoutes = assignmentsByVillage.get(v.id) ?? []
      const assignedTotal = vRoutes.reduce((acc, r) => acc + r.evacuees, 0)
      const usesFlooded = vRoutes.some((r) => r.uses_flooded)
      const vulnerablePop = Math.round(v.population * v.vulnerable_share)
      const isCrit = v.vulnerability === 'critical' || Boolean(unserved)
      const size = v.vulnerability === 'critical' ? 17 : 14

      let statusLabel = 'Evacuation Assigned'
      let statusBg = '#064e3b'
      let statusFg = '#6ee7b7'
      if (vRoutes.length === 0 && unserved) {
        statusLabel = 'Isolated / Blocked'
        statusBg = '#7f1d1d'
        statusFg = '#fecaca'
      } else if (unserved) {
        statusLabel = `Partial (${formatNumber(unserved.unassigned)} unserved)`
        statusBg = '#7c2d12'
        statusFg = '#fed7aa'
      } else if (usesFlooded) {
        statusLabel = 'Detour via Flooded Road'
        statusBg = '#78350f'
        statusFg = '#fde68a'
      } else if (vRoutes.length === 0) {
        statusLabel = 'Registry Only (Demo)'
        statusBg = '#1e293b'
        statusFg = '#cbd5e1'
      }

      const shelterListHtml =
        vRoutes.length > 0
          ? vRoutes
              .map(
                (r) =>
                  `<div style="display:flex;justify-content:space-between;font-size:10px;padding:2px 0;border-bottom:1px solid #1e293b">
                    <span style="color:#e2e8f0">${escapeHtml(r.shelter_name)}</span>
                    <strong style="color:#38bdf8">${formatNumber(r.evacuees)} (${r.travel_min}m)</strong>
                  </div>`,
              )
              .join('')
          : '<div style="font-size:10px;color:#fca5a5;font-style:italic">No open route assigned</div>'

      const icon = L.divIcon({
        className: '',
        html: `<div class="${isCrit ? 'cg-pulse' : ''}" style="color:${col};width:${size}px;height:${size}px;border-radius:9999px;background:${col};border:2px solid #ffffff;box-shadow:0 2px 10px rgba(0,0,0,0.65)"></div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      })

      L.marker([v.lat, v.lng], { icon })
        .bindPopup(
          `<div style="min-width:225px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:2px">
              <div style="font-weight:700;font-size:13px;color:#f8fafc">${escapeHtml(v.name)}</div>
              <span style="background:${statusBg};color:${statusFg};font-size:9px;font-weight:700;padding:1px 6px;border-radius:99px;white-space:nowrap">${escapeHtml(statusLabel)}</span>
            </div>
            <div style="color:#94a3b8;font-size:10px;margin-bottom:8px">${escapeHtml(v.zone)} · Elev. ${v.elevation_m}m · Surge ${v.surge_risk_m}m · Demo</div>
            <div style="display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:11px;margin-bottom:8px">
              <span style="color:#94a3b8">Population:</span>
              <strong style="text-align:right;color:#f8fafc">${formatNumber(v.population)}</strong>
              <span style="color:#94a3b8">Vulnerable pop.:</span>
              <strong style="text-align:right;color:#fcd34d">${formatNumber(vulnerablePop)} (${Math.round(v.vulnerable_share * 100)}%)</strong>
              <span style="color:#94a3b8">Risk level:</span>
              <strong style="text-align:right;color:${col};text-transform:uppercase">${escapeHtml(v.vulnerability)}</strong>
              <span style="color:#94a3b8">Assigned / Target:</span>
              <strong style="text-align:right;color:#38bdf8">${formatNumber(assignedTotal)} / ${formatNumber(v.evac_target)}</strong>
            </div>
            <div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#94a3b8;margin-bottom:3px">Assigned Shelter(s)</div>
            <div style="margin-bottom:6px">${shelterListHtml}</div>
            ${unserved ? `<div style="margin-top:4px;padding:4px 6px;border-radius:6px;background:#7f1d1d;color:#fecaca;font-size:10px">⚠ ${formatNumber(unserved.unassigned)} unassigned — ${escapeHtml(unserved.reason)}</div>` : ''}
            <div style="color:#94a3b8;font-size:10px;margin-top:5px">${escapeHtml(v.notes)}</div>
          </div>`,
        )
        .addTo(layers.nodes)
    }
  }, [region, plan, closedRoadIds, floodedRoadIds, selectedRouteId, showRoads, showRoutes, baseStyle])

  const resetView = () => {
    mapRef.current?.setView(MAP_CENTER, MAP_DEFAULT_ZOOM, { animate: true })
  }

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
      <div
        ref={containerRef}
        className="h-full w-full"
        style={{ minHeight: typeof minHeight === 'number' ? `${minHeight}px` : minHeight }}
      />

      {/* Top-left floating layer toolbar */}
      <div className="pointer-events-auto absolute top-3 left-3 z-[400] flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/90 px-2 py-1.5 shadow-xl backdrop-blur-md">
        <Layers className="h-3.5 w-3.5 text-sky-400 mr-0.5" />
        {[
          { label: 'Routes', active: showRoutes, toggle: () => setShowRoutes((v) => !v) },
          { label: 'Roads', active: showRoads, toggle: () => setShowRoads((v) => !v) },
          { label: 'Risk Zones', active: showHazards, toggle: () => setShowHazards((v) => !v) },
          { label: 'Cyclone Area', active: showTrack, toggle: () => setShowTrack((v) => !v) },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={item.toggle}
            className={`cursor-pointer rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
              item.active
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
        <div className="mx-0.5 h-3.5 w-px bg-slate-700" />
        <div className="inline-flex rounded border border-slate-800 bg-slate-900 p-0.5">
          {MAP_LAYER_LIST.map((layerId) => {
            const p = TILE_PROVIDERS[layerId]
            const active = baseStyle === layerId
            return (
              <button
                key={layerId}
                type="button"
                onClick={() => {
                  setTileWarning(null)
                  setBaseStyle(layerId)
                  saveMapLayer(layerId)
                }}
                title={p.label}
                className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                  active ? 'bg-sky-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                {p.shortLabel}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            const center = mapRef.current?.getCenter()
            if (center) {
              setStreetViewTarget({ lat: center.lat, lng: center.lng, label: region.meta.name || 'Coastal Sector' })
            }
          }}
          className="cursor-pointer inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:text-white"
          title="Open Street View"
        >
          <Eye className="h-3 w-3" /> Street View
        </button>
        <button
          type="button"
          onClick={resetView}
          className="cursor-pointer rounded border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:text-white"
          title={`Recenter on ${region.meta.name || 'Coastal Sector'}`}
        >
          <RotateCcw className="h-3 w-3" />
        </button>
      </div>

      {streetViewTarget && (
        <StreetViewModal
          lat={streetViewTarget.lat}
          lng={streetViewTarget.lng}
          label={streetViewTarget.label}
          onClose={() => setStreetViewTarget(null)}
        />
      )}

      {/* Bottom-left compact legend */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-800/90 bg-slate-950/90 px-2.5 py-1.5 text-[10px] text-slate-300 shadow-lg backdrop-blur-md">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-red-500 border border-white/80" /> Critical Village
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-orange-500 border border-white/80" /> High Risk
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-slate-900 border border-emerald-500 text-[8px] font-bold text-emerald-400">S</span> Shelter
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-purple-500/40 border border-purple-400" /> Cyclone Zone
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-1 w-4 rounded bg-emerald-700 border border-white/70" /> Available Route
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-1 w-4 border-t-[3px] border-dashed border-orange-700" /> High-Risk
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-1 w-4 border-t-[3px] border-dashed border-red-800" /> Closed
        </span>
      </div>

      {/* Top-right demo-data notice */}
      {tileWarning && (
        <div className="pointer-events-none absolute top-14 left-3 z-[400] rounded-md border border-amber-500/40 bg-amber-950/90 px-2.5 py-1 text-[10px] text-amber-200">
          {tileWarning}
        </div>
      )}
      {!compact && (
        <div className="pointer-events-none absolute top-3 right-3 z-[400] hidden sm:flex flex-col items-end gap-1">
          <div className="rounded-md border border-amber-500/35 bg-slate-950/90 px-2 py-0.5 text-[10px] font-medium text-amber-300 backdrop-blur-sm">
            Demo Region: {region.meta.name || 'Coastal Sector'} · Simulated Data Only
          </div>
          <div className="rounded-md border border-slate-800/80 bg-slate-950/85 px-2 py-0.5 text-[10px] text-slate-400 backdrop-blur-sm">
            Click any road segment to simulate flooding or closure
          </div>
        </div>
      )}
    </div>
  )
}
