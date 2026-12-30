import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { Layers, Eye, RotateCcw } from 'lucide-react'
import {
  getSavedMapLayer,
  MAP_LAYER_LIST,
  OSM_TILE_LAYER_OPTIONS,
  saveMapLayer,
  TILE_PROVIDERS,
  type MapTileProviderId,
} from '@/lib/mapConfig'
import { getBedStatus } from '@/lib/shelterStatus'
import type { RoadRouteOption } from '@/lib/routing'
import { StreetViewModal } from '@/components/StreetViewModal'
import type { NationalMapOverviewPayload } from '@/lib/auth'
import type { CycloneStatusPayload, SynchronizedPlanPayload } from '@/lib/types'

const ROUTE_STATUS_COLORS = {
  available: '#047857', // deep emerald / dark green (high contrast on terrain)
  highRisk: '#c2410c',  // strong burnt orange
  closed: '#991b1b',    // dark crimson red
  unverified: '#475569', // slate grey
}

type RouteFilterMode = 'all' | 'available' | 'high_risk' | 'closed'

function bearingDeg(a: [number, number], b: [number, number]): number {
  const dy = b[0] - a[0]
  const dx = (b[1] - a[1]) * Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180))
  return (Math.atan2(dx, dy) * 180) / Math.PI
}

interface IndiaCycloneMapProps {
  status: CycloneStatusPayload
  syncPlan?: SynchronizedPlanPayload | null
  stateBoundaries: GeoJSON.FeatureCollection | null
  districtBoundaries: GeoJSON.FeatureCollection | null
  minHeight?: number | string
  evacuationMode?: boolean
  focusState?: string | null
  selectedRouteKey?: string | null
  onSelectRouteKey?: (key: string | null) => void
  roadRoutesMap?: Record<string, RoadRouteOption[]>
  selectedRouteOptionIdx?: number
  fitRouteTrigger?: number
  nationalMapData?: NationalMapOverviewPayload | null
}

const INDIA_CENTER: [number, number] = [22.4, 79.2]
const INDIA_ZOOM = 4

const RISK_HEX = {
  LOW: '#22c55e',
  MODERATE: '#eab308',
  HIGH: '#f97316',
  'VERY HIGH': '#ef4444',
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function IndiaCycloneMap({
  status,
  syncPlan = null,
  stateBoundaries,
  districtBoundaries,
  minHeight = 520,
  evacuationMode = false,
  focusState = null,
  selectedRouteKey = null,
  onSelectRouteKey,
  roadRoutesMap = {},
  selectedRouteOptionIdx = 0,
  fitRouteTrigger = 0,
  nationalMapData = null,
}: IndiaCycloneMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const callbacksRef = useRef({ onSelectRouteKey })
  useEffect(() => {
    callbacksRef.current = { onSelectRouteKey }
  }, [onSelectRouteKey])
  const layersRef = useRef<{
    districts: L.LayerGroup
    states: L.LayerGroup
    cone: L.LayerGroup
    comparison: L.LayerGroup
    tracks: L.LayerGroup
    nationalLayer: L.LayerGroup
    evacRoutes: L.LayerGroup
    geoLabels: L.LayerGroup
    cyclone: L.LayerGroup
  } | null>(null)
  const canvasRendererRef = useRef<L.Canvas | null>(null)

  const [currentZoom, setCurrentZoom] = useState<number>(INDIA_ZOOM)
  const [baseStyle, setBaseStyle] = useState<MapTileProviderId>(() => getSavedMapLayer())
  const [tileWarning, setTileWarning] = useState<string | null>(null)
  const [streetViewTarget, setStreetViewTarget] = useState<{ lat: number; lng: number; label: string } | null>(null)
  const [showDistricts, setShowDistricts] = useState(true)
  const [showStates, setShowStates] = useState(true)
  const [showCone, setShowCone] = useState(true)
  const [showTrack, setShowTrack] = useState(true)
  const [showEvacRoutes, setShowEvacRoutes] = useState(true)
  const [routeFilter, setRouteFilter] = useState<RouteFilterMode>('all')

  // Initialize map once centered on India (10 coastal/southern/eastern states)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      center: INDIA_CENTER,
      zoom: INDIA_ZOOM,
      zoomControl: false,
      preferCanvas: false,
    })
    L.control.zoom({ position: 'bottomright' }).addTo(map)

    // Dedicated high-z panes so evacuation routes, real geo labels & markers ALWAYS render sharply ABOVE terrain & district fills
    const routesPane = map.createPane('evacRoutesPane')
    routesPane.style.zIndex = '620'
    const geoLabelsPane = map.createPane('geoLabelsPane')
    geoLabelsPane.style.zIndex = '635'
    geoLabelsPane.style.pointerEvents = 'none'
    const markersPane = map.createPane('evacMarkersPane')
    markersPane.style.zIndex = '650'
    canvasRendererRef.current = L.canvas({ padding: 0.4, pane: 'evacRoutesPane' })

    layersRef.current = {
      districts: L.layerGroup().addTo(map),
      states: L.layerGroup().addTo(map),
      cone: L.layerGroup().addTo(map),
      comparison: L.layerGroup().addTo(map),
      tracks: L.layerGroup().addTo(map),
      nationalLayer: L.layerGroup().addTo(map),
      evacRoutes: L.layerGroup().addTo(map),
      geoLabels: L.layerGroup().addTo(map),
      cyclone: L.layerGroup().addTo(map),
    }
    mapRef.current = map

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom())
    })
    map.on('click', (ev: L.LeafletMouseEvent) => {
      callbacksRef.current.onSelectRouteKey?.(null)
      setStreetViewTarget((prev) =>
        prev
          ? {
              lat: ev.latlng.lat,
              lng: ev.latlng.lng,
              label: 'Selected Map Point',
            }
          : prev,
      )
    })

    let rafId = 0
    const resizeObs = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => map.invalidateSize({ animate: false }))
    })
    resizeObs.observe(containerRef.current)
    const initTimer = window.setTimeout(() => map.invalidateSize({ animate: false }), 120)

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      window.clearTimeout(initTimer)
      resizeObs.disconnect()
      map.remove()
      mapRef.current = null
      layersRef.current = null
    }
  }, [])

  // Configurable tile provider (defaults to OpenStreetMap — no API key)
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
      // Only fall back after sustained failures, and DO NOT poison sessionStorage!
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

  // Render dynamic risk-colored district & state boundaries
  useEffect(() => {
    const layers = layersRef.current
    if (!layers) return
    layers.districts.clearLayers()
    layers.states.clearLayers()

    const districtRiskMap = new Map(status.districts.map((d) => [d.id, d]))
    const stateRiskMap = new Map(status.states.map((s) => [s.state, s]))
    const isDark = TILE_PROVIDERS[baseStyle].isDark

    if (showDistricts && districtBoundaries) {
      L.geoJSON(districtBoundaries, {
        style: (feat) => {
          const id = String(feat?.properties?.id ?? '')
          const risk = districtRiskMap.get(id)
          const level = risk?.risk_level ?? 'LOW'
          const color = RISK_HEX[level]
          const opacity =
            level === 'VERY HIGH'
              ? 0.56
              : level === 'HIGH'
                ? 0.45
                : level === 'MODERATE'
                  ? 0.34
                  : 0.16
          return {
            color: isDark ? 'rgba(148,163,184,0.35)' : 'rgba(51,65,85,0.38)',
            weight: 0.7,
            fillColor: color,
            fillOpacity: opacity,
          }
        },
        onEachFeature: (feat, layer) => {
          const id = String(feat?.properties?.id ?? '')
          const risk = districtRiskMap.get(id)
          if (!risk) return
          const col = RISK_HEX[risk.risk_level]
          const warnHtml = risk.is_official_warning
            ? `<div style="margin-top:4px;color:#38bdf8;font-weight:600">IMD Official Warning: ${escapeHtml(risk.official_warning_color ?? '')}</div>`
            : `<div style="margin-top:4px;color:#94a3b8;font-size:10px">No official IMD warning loaded (calculated exposure score)</div>`

          layer.bindTooltip(
            `<div>
              <strong>${escapeHtml(risk.district)}</strong>, ${escapeHtml(risk.state)}<br/>
              <span style="color:${col};font-weight:700">${escapeHtml(risk.risk_level)}</span> · Score ${risk.exposure_score}/100<br/>
              Track dist: ${risk.distance_to_track_km} km · Est. wind: ${risk.estimated_wind_kmh} km/h
            </div>`,
            { className: 'cg-tooltip', sticky: true },
          )

          layer.bindPopup(
            `<div style="min-width:225px">
              <div style="font-weight:700;font-size:13px;color:#f8fafc">${escapeHtml(risk.district)}</div>
              <div style="font-size:10px;color:#94a3b8;margin-bottom:6px">${escapeHtml(risk.state)}${risk.is_coastal ? ' · Coastal District' : ' · Inland District'}</div>
              <div style="display:grid;grid-template-columns:1fr auto;gap:2px 10px;font-size:11px">
                <span style="color:#94a3b8">Calculated Risk:</span>
                <strong style="color:${col}">${escapeHtml(risk.calculated_risk_level)} (${risk.exposure_score}/100)</strong>
                <span style="color:#94a3b8">Distance to Track:</span>
                <strong style="color:#f8fafc">${risk.distance_to_track_km} km</strong>
                <span style="color:#94a3b8">Distance to Eye:</span>
                <strong style="color:#f8fafc">${risk.distance_to_eye_km} km</strong>
                <span style="color:#94a3b8">Est. Wind / Rain:</span>
                <strong style="color:#f8fafc">${risk.estimated_wind_kmh} km/h · ${risk.estimated_rainfall_mm} mm</strong>
                <span style="color:#94a3b8">Uncertainty Cone:</span>
                <strong style="color:${risk.in_uncertainty_cone ? '#fca5a5' : '#94a3b8'}">${risk.in_uncertainty_cone ? 'Inside' : 'Outside'}</strong>
              </div>
              ${warnHtml}
            </div>`,
          )
        },
      }).addTo(layers.districts)
    }

    if (showStates && stateBoundaries) {
      L.geoJSON(stateBoundaries, {
        interactive: !showDistricts,
        style: (feat) => {
          const stName = String(feat?.properties?.state ?? '')
          const risk = stateRiskMap.get(stName)
          const level = risk?.risk_level ?? 'LOW'
          const stroke = isDark ? '#cbd5e1' : '#1e293b'
          return {
            color: level === 'VERY HIGH' ? '#dc2626' : level === 'HIGH' ? '#ea580c' : stroke,
            weight: level === 'VERY HIGH' || level === 'HIGH' ? 2.2 : 1.5,
            fillColor: RISK_HEX[level],
            fillOpacity: showDistricts ? 0.03 : level === 'VERY HIGH' ? 0.48 : level === 'HIGH' ? 0.36 : level === 'MODERATE' ? 0.26 : 0.14,
          }
        },
        onEachFeature: (feat, layer) => {
          if (showDistricts) return
          const stName = String(feat?.properties?.state ?? '')
          const risk = stateRiskMap.get(stName)
          if (!risk) return
          layer.bindTooltip(
            `<div>
              <strong>${escapeHtml(risk.state)}</strong><br/>
              <span style="color:${RISK_HEX[risk.risk_level]};font-weight:700">${escapeHtml(risk.risk_level)}</span> · Max score ${risk.max_district_score}/100<br/>
              High/Very High districts: ${risk.high_or_very_high_districts} / ${risk.district_count}
            </div>`,
            { className: 'cg-tooltip', sticky: true },
          )
        },
      }).addTo(layers.states)
    }
  }, [status.districts, status.states, stateBoundaries, districtBoundaries, showDistricts, showStates, baseStyle])

  // Render uncertainty cone, observed track (solid), forecast track (dashed), comparison track & moving cyclone marker
  useEffect(() => {
    const layers = layersRef.current
    if (!layers) return
    layers.cone.clearLayers()
    layers.comparison.clearLayers()
    layers.tracks.clearLayers()
    layers.evacRoutes.clearLayers()
    layers.cyclone.clearLayers()

    // Cone of uncertainty polygon
    if (showCone && status.cone_polygon.length >= 3) {
      L.polygon(status.cone_polygon, {
        color: '#a855f7',
        weight: 1.5,
        dashArray: '5 5',
        fillColor: '#a855f7',
        fillOpacity: 0.16,
      })
        .bindTooltip(
          `<strong>Uncertainty Cone</strong><br/>${escapeHtml(
            status.cone_source === 'imd_official'
              ? 'Official IMD cone geometry'
              : 'Derived from scenario forecast radii (Demo)',
          )}`,
          { className: 'cg-tooltip', sticky: true },
        )
        .addTo(layers.cone)
    }

    // Optional comparison scenario track
    if (showTrack && status.comparison) {
      const cmpPts = [...status.comparison.observed_track, ...status.comparison.forecast_track].map(
        (p) => [p.lat, p.lng] as [number, number],
      )
      if (cmpPts.length >= 2) {
        L.polyline(cmpPts, {
          color: '#64748b',
          weight: 2.5,
          dashArray: '4 8',
          opacity: 0.75,
        })
          .bindTooltip(
            `<strong>Comparison Track:</strong> ${escapeHtml(status.comparison.name)}`,
            { className: 'cg-tooltip', sticky: true },
          )
          .addTo(layers.comparison)
      }
    }

    if (showTrack) {
      // Observed track = SOLID line
      if (status.observed_track.length >= 2) {
        const obsCoords = status.observed_track.map((p) => [p.lat, p.lng] as [number, number])
        L.polyline(obsCoords, {
          color: '#0f172a',
          weight: 5,
          opacity: 0.65,
        }).addTo(layers.tracks)
        L.polyline(obsCoords, {
          color: '#0284c7',
          weight: 3.2,
          opacity: 0.95,
        })
          .bindTooltip('<strong>Observed Track</strong> (Solid line)', {
            className: 'cg-tooltip',
            sticky: true,
          })
          .addTo(layers.tracks)
      }

      // Forecast track = DASHED line
      if (status.forecast_track.length >= 2) {
        const fcCoords = status.forecast_track.map((p) => [p.lat, p.lng] as [number, number])
        L.polyline(fcCoords, {
          color: '#dc2626',
          weight: 3.2,
          dashArray: '8 7',
          opacity: 0.95,
        })
          .bindTooltip('<strong>Forecast Track</strong> (Dashed line)', {
            className: 'cg-tooltip',
            sticky: true,
          })
          .addTo(layers.tracks)
      }

      // Track waypoints
      const activeHour = status.current_position.hour_offset
      for (const pt of status.timeline) {
        const isCurrent = pt.hour_offset === activeHour
        if (isCurrent) continue
        const isObs = pt.phase === 'observed'
        L.circleMarker([pt.lat, pt.lng], {
          radius: 4.5,
          color: '#ffffff',
          weight: 1.5,
          fillColor: isObs ? '#0284c7' : '#ef4444',
          fillOpacity: 1,
        })
          .bindTooltip(
            `<div>
              <strong>${escapeHtml(pt.label)}</strong> (${isObs ? 'Observed' : 'Forecast'})<br/>
              ${pt.lat.toFixed(2)}°N, ${pt.lng.toFixed(2)}°E · ${pt.wind_kmh} km/h
              ${pt.rainfall_mm_24h ? `<br/>Rain est: ${pt.rainfall_mm_24h} mm/24h` : ''}
            </div>`,
            { className: 'cg-tooltip', direction: 'top' },
          )
          .addTo(layers.tracks)
      }

      // Landfall marker (only when supported by forecast data)
      if (status.landfall) {
        L.marker([status.landfall.lat, status.landfall.lng], {
          icon: L.divIcon({
            className: '',
            html: `<div style="width:20px;height:20px;border-radius:9999px;background:#7f1d1d;border:2px solid #fca5a5;color:#fff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.6)">L</div>`,
            iconSize: [20, 20],
            iconAnchor: [10, 10],
          }),
        })
          .bindPopup(
            `<div>
              <strong>Projected Landfall ${status.is_demo_mode ? '(DEMO)' : '(IMD)'}</strong><br/>
              ${escapeHtml(status.landfall.region)}<br/>
              ETA: ${escapeHtml(status.landfall.eta_label)}<br/>
              ${status.landfall.lat.toFixed(2)}°N, ${status.landfall.lng.toFixed(2)}°E
            </div>`,
          )
          .addTo(layers.tracks)
      }
    }

    // Active moving cyclone eye marker
    const cur = status.current_position
    const eyeColor = cur.wind_kmh >= 118 ? '#ef4444' : cur.wind_kmh >= 62 ? '#f97316' : '#0ea5e9'
    const icon = L.divIcon({
      className: '',
      html: `<div class="cg-pulse" style="color:${eyeColor};width:30px;height:30px;border-radius:9999px;background:${eyeColor};border:2.5px solid #ffffff;box-shadow:0 0 18px rgba(0,0,0,0.65);display:flex;align-items:center;justify-content:center;color:#ffffff;font-size:16px;font-weight:800">
        🌀
      </div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
    })
    L.marker([cur.lat, cur.lng], { icon, zIndexOffset: 1000 })
      .bindPopup(
        `<div style="min-width:215px">
          <div style="font-weight:700;font-size:13px;color:#f8fafc">${escapeHtml(status.cyclone_name)}</div>
          <div style="font-size:10px;color:#fbbf24;margin-bottom:6px">${escapeHtml(status.is_demo_mode ? 'DEMONSTRATION MODE' : 'LIVE IMD DATA')} · ${escapeHtml(cur.label)}</div>
          <div style="display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:11px">
            <span style="color:#94a3b8">Position:</span><strong>${cur.lat.toFixed(2)}°N, ${cur.lng.toFixed(2)}°E</strong>
            <span style="color:#94a3b8">Wind Speed:</span><strong>${cur.wind_kmh} km/h</strong>
            <span style="color:#94a3b8">Pressure:</span><strong>${cur.pressure_hpa || 'N/A'} hPa</strong>
            <span style="color:#94a3b8">Movement:</span><strong>${escapeHtml(status.movement.direction_compass)} @ ${status.movement.speed_kmh} km/h</strong>
            <span style="color:#94a3b8">Rainfall (24h):</span><strong>${cur.rainfall_mm_24h} mm</strong>
          </div>
        </div>`,
      )
      .addTo(layers.cyclone)

    // Render auto-generated demo village -> shelter evacuation routes when synced
    if (showEvacRoutes && syncPlan) {
      const stateFilter = focusState && focusState !== 'ALL' ? focusState.toLowerCase() : null
      const filteredAllocations = stateFilter
        ? syncPlan.allocations.filter((a) => a.state.toLowerCase() === stateFilter)
        : syncPlan.allocations
      const filteredShelters = stateFilter
        ? syncPlan.shelters.filter((s) => s.state.toLowerCase() === stateFilter)
        : syncPlan.shelters
      const filteredVillages = stateFilter
        ? syncPlan.villages.filter((v) => v.state.toLowerCase() === stateFilter)
        : syncPlan.villages

      // Build village -> assigned route lookup and shelter -> assigned villages lookup
      const allocByVillage = new Map<string, typeof filteredAllocations>()
      const villagesByShelter = new Map<string, { village_name: string; evacuees: number; dist: string }[]>()
      for (const a of filteredAllocations) {
        const vl = allocByVillage.get(a.village_id) ?? []
        vl.push(a)
        allocByVillage.set(a.village_id, vl)
        const sl = villagesByShelter.get(a.shelter_id) ?? []
        sl.push({
          village_name: a.village_name,
          evacuees: a.assigned_evacuees,
          dist: `${a.distance_km ?? '?'} km / ${a.travel_min ?? '?'}m`,
        })
        villagesByShelter.set(a.shelter_id, sl)
      }

      filteredAllocations.slice(0, 140).forEach((alloc) => {
        const routeKey = `${alloc.village_id}->${alloc.shelter_id}`
        const isSelected = selectedRouteKey === routeKey
        const dimmed = selectedRouteKey !== null && !isSelected
        const isStandby = Boolean((alloc as { is_standby?: boolean }).is_standby) || alloc.route_status === 'standby_available'
        const isOverflow = Boolean((alloc as { is_overflow_transfer?: boolean }).is_overflow_transfer) || alloc.route_status === 'overflow_transfer' || alloc.route_status === 'overflow_safest' || alloc.route_status === 'overflow_risky'
        const isOverflowRisky = alloc.route_status === 'overflow_risky' || (alloc as { transfer_tier?: string }).transfer_tier === 'risky'
        const roadOptions = roadRoutesMap[routeKey]

        if (roadOptions && roadOptions.length > 0) {
          // Draw ALL feasible alternate road corridors subtly (and boldly when selected) so available backups stay visible
          roadOptions.forEach((opt, optIdx) => {
            const activeIdx = isSelected ? Math.min(selectedRouteOptionIdx, roadOptions.length - 1) : 0
            if (optIdx === activeIdx || !opt.geometry || opt.geometry.length < 2) return
            const altCat: Exclude<RouteFilterMode, 'all'> = opt.is_blocked
              ? 'closed'
              : opt.flood_exposure === 'HIGH' || opt.hazard_level === 'HIGH'
                ? 'high_risk'
                : 'available'
            if (routeFilter !== 'all' && routeFilter !== altCat) return
            if (!isSelected && optIdx > 2 && altCat !== 'available') return
            L.polyline(opt.geometry, {
              pane: 'evacRoutesPane',
              color: opt.is_blocked
                ? ROUTE_STATUS_COLORS.closed
                : opt.hazard_level === 'HIGH'
                  ? ROUTE_STATUS_COLORS.highRisk
                  : '#059669',
              weight: isSelected ? (opt.is_blocked ? 4 : 3.4) : 2.3,
              dashArray: isSelected ? '7 7' : '5 6',
              opacity: isSelected ? (opt.is_blocked ? 0.85 : 0.78) : dimmed ? 0.14 : 0.55,
            })
              .bindTooltip(
                `<div>
                  <strong>${escapeHtml(opt.rank_label)}</strong><br/>
                  Status: <strong>${escapeHtml(opt.is_blocked ? 'CLOSED / BLOCKED' : opt.road_status)}</strong><br/>
                  ${opt.distance_km} km · ${opt.travel_min} min · Hazard: ${escapeHtml(opt.hazard_level)}<br/>
                  ${escapeHtml(opt.reason)}
                </div>`,
                { className: 'cg-tooltip', sticky: true },
              )
              .on('click', (e) => {
                L.DomEvent.stopPropagation(e)
                callbacksRef.current.onSelectRouteKey?.(routeKey)
              })
              .addTo(layers.evacRoutes)
          })

          // For overflow risky twin, pick the distinct highest-hazard/alternate real OSRM option (never duplicating the safest geometry when >=2 exist)
          const riskyIdx = roadOptions.length > 1
            ? roadOptions.reduce((best, r, i) => (i > 0 && r.hazard_score >= roadOptions[best].hazard_score ? i : best), 1)
            : 0
          const activeOpt = isOverflowRisky
            ? roadOptions[riskyIdx]
            : roadOptions[isSelected ? Math.min(selectedRouteOptionIdx, roadOptions.length - 1) : 0]
          if (!activeOpt || activeOpt.geometry.length < 2) return
          const cat: Exclude<RouteFilterMode, 'all'> = activeOpt.is_blocked
            ? 'closed'
            : isOverflowRisky
              ? 'high_risk'
              : activeOpt.is_safest
                ? 'available'
                : activeOpt.flood_exposure === 'HIGH' || activeOpt.hazard_level === 'HIGH'
                  ? 'high_risk'
                  : 'available'
          if (routeFilter !== 'all' && routeFilter !== cat) return

          const lineColor =
            cat === 'closed'
              ? ROUTE_STATUS_COLORS.closed
              : cat === 'high_risk'
                ? ROUTE_STATUS_COLORS.highRisk
                : isOverflow
                  ? '#0e7490'
                  : ROUTE_STATUS_COLORS.available

          // Crisp white halo underneath so dark green/teal/orange/red pop cleanly on Terrain maps
          L.polyline(activeOpt.geometry, {
            pane: 'evacRoutesPane',
            color: '#ffffff',
            weight: isSelected ? 10 : isOverflow ? 8 : 7,
            opacity: dimmed ? 0.2 : 0.88,
            interactive: false,
          }).addTo(layers.evacRoutes)

          L.polyline(activeOpt.geometry, {
            pane: 'evacRoutesPane',
            color: lineColor,
            weight: isSelected ? 6.5 : isOverflow ? 4.4 : isStandby ? 3.4 : evacuationMode ? 4.5 : 3.8,
            dashArray: cat === 'closed' ? '9 7' : isOverflowRisky ? '7 6' : isOverflow ? '10 5' : isStandby ? '6 5' : undefined,
            opacity: dimmed ? 0.3 : isStandby ? 0.88 : 1,
            lineCap: 'round',
            lineJoin: 'round',
          })
            .bindTooltip(
              `<div>
                <strong>${escapeHtml(alloc.village_name)} → ${escapeHtml(alloc.shelter_name)}</strong><br/>
                <span style="color:${cat === 'closed' ? '#fca5a5' : cat === 'high_risk' ? '#fdba74' : isOverflow ? '#67e8f9' : '#6ee7b7'};font-weight:700">${cat === 'closed' ? 'CLOSED / BLOCKED' : isOverflowRisky ? 'OVERFLOW RISKY: FILLED → EMPTY SHELTER' : cat === 'high_risk' ? 'HIGH-RISK ROUTE' : isOverflow ? 'OVERFLOW SAFEST: FILLED → EMPTY SHELTER' : isStandby ? 'STANDBY / OPEN-SPACE SHELTER ROUTE' : 'AVAILABLE EVAC ROUTE'}</span> · ${activeOpt.distance_km} km · ${activeOpt.travel_min} min<br/>
                ${isOverflow ? `Target open beds: <strong>${(alloc as { available_beds?: number }).available_beds ?? 'Open'}</strong> · Origin load: <strong>${(alloc as { source_occupancy_pct?: number }).source_occupancy_pct ?? 'Full'}%</strong><br/>` : isStandby ? `Open beds available: <strong>${(alloc as { available_beds?: number }).available_beds ?? 'Open'}</strong> (ready for overflow)<br/>` : `Evacuees: <strong>${alloc.assigned_evacuees}</strong> · `}Hazard: <strong>${escapeHtml(isOverflowRisky ? 'HIGH / ELEVATED' : activeOpt.hazard_level)}</strong><br/>
                <span style="color:#94a3b8;font-size:10px">${escapeHtml(isOverflowRisky ? 'Alternate higher-exposure transfer road — use Safest route first.' : activeOpt.reason)}</span>
              </div>`,
              { className: 'cg-tooltip', sticky: true },
            )
            .on('click', (e) => {
              L.DomEvent.stopPropagation(e)
              callbacksRef.current.onSelectRouteKey?.(isSelected ? null : routeKey)
            })
            .addTo(layers.evacRoutes)

          // Directional arrows along active/selected real road route (plus midpoint arrow on unselected safest corridors)
          if (isSelected && activeOpt.geometry.length >= 6) {
            const pts = activeOpt.geometry
            const arrowFractions = [0.22, 0.45, 0.68, 0.85]
            for (const frac of arrowFractions) {
              const ai = Math.min(pts.length - 2, Math.max(1, Math.floor(pts.length * frac)))
              const deg = bearingDeg(pts[ai], pts[ai + 1])
              L.marker(pts[ai], {
                interactive: false,
                icon: L.divIcon({
                  className: '',
                  html: `<div style="transform:rotate(${deg - 90}deg);color:#ffffff;background:${lineColor};border:1.5px solid #ffffff;width:17px;height:17px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:900;box-shadow:0 1px 5px rgba(0,0,0,0.75)">▸</div>`,
                  iconSize: [17, 17],
                  iconAnchor: [8.5, 8.5],
                }),
              }).addTo(layers.evacRoutes)
            }

            // Midpoint distance & ETA pill badge on map
            const midPt = pts[Math.floor(pts.length / 2)]
            L.marker(midPt, {
              interactive: false,
              icon: L.divIcon({
                className: '',
                html: `<div style="white-space:nowrap;background:#0f172a;border:2px solid ${lineColor};color:#f8fafc;font-size:10px;font-weight:700;padding:2px 8px;border-radius:9999px;box-shadow:0 2px 10px rgba(0,0,0,0.75)">${activeOpt.distance_km} km · ${activeOpt.travel_min} min</div>`,
                iconSize: [102, 20],
                iconAnchor: [51, 28],
              }),
            }).addTo(layers.evacRoutes)
          } else if (cat === 'available' && activeOpt.geometry.length >= 6) {
            const pts = activeOpt.geometry
            const ai = Math.floor(pts.length * 0.55)
            const deg = bearingDeg(pts[ai], pts[Math.min(pts.length - 1, ai + 1)])
            L.marker(pts[ai], {
              interactive: false,
              pane: 'evacMarkersPane',
              icon: L.divIcon({
                className: '',
                html: `<div style="transform:rotate(${deg - 90}deg);color:#ffffff;background:#047857;border:1.5px solid #ffffff;width:15px;height:15px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:900;box-shadow:0 1px 4px rgba(0,0,0,0.65)">▸</div>`,
                iconSize: [15, 15],
                iconAnchor: [7.5, 7.5],
              }),
            }).addTo(layers.evacRoutes)
          }
          return
        }

        // Before OSRM road route is loaded, render GREY unverified dashed link clearly
        if (routeFilter !== 'all') return
        if (!alloc.polyline || alloc.polyline.length < 2) return
        L.polyline(alloc.polyline, {
          pane: 'evacRoutesPane',
          color: ROUTE_STATUS_COLORS.unverified,
          weight: isSelected ? 3.8 : 2.2,
          dashArray: '5 6',
          opacity: dimmed ? 0.2 : isSelected ? 0.95 : 0.65,
        })
          .bindTooltip(
            `<div>
              <strong>${escapeHtml(alloc.village_name)} → ${escapeHtml(alloc.shelter_name)}</strong><br/>
              <span style="color:#cbd5e1;font-weight:600">UNVERIFIED / PENDING OSRM ROAD ROUTE</span><br/>
              Click to load real road geometry · ${alloc.assigned_evacuees} evacuees
            </div>`,
            { className: 'cg-tooltip', sticky: true },
          )
          .on('click', (e) => {
            L.DomEvent.stopPropagation(e)
            callbacksRef.current.onSelectRouteKey?.(isSelected ? null : routeKey)
          })
          .addTo(layers.evacRoutes)
      })

      // Village markers in evacuation mode (clicking selects & loads its shelter road route!)
      if (evacuationMode) {
        for (const v of filteredVillages.slice(0, 80)) {
          const vCol = RISK_HEX[v.cyclone_exposure_level] ?? '#f97316'
          const vAllocs = allocByVillage.get(v.id) ?? []
          const primaryAlloc = vAllocs[0]
          const primaryKey = primaryAlloc ? `${primaryAlloc.village_id}->${primaryAlloc.shelter_id}` : null
          L.circleMarker([v.lat, v.lng], {
            pane: 'evacMarkersPane',
            radius: v.cyclone_exposure_level === 'VERY HIGH' ? 6.5 : 5,
            color: '#ffffff',
            weight: 1.5,
            fillColor: vCol,
            fillOpacity: 0.98,
          })
            .on('click', () => {
              if (primaryKey) callbacksRef.current.onSelectRouteKey?.(primaryKey)
            })
            .bindPopup(
              `<div style="min-width:220px">
                <div style="font-weight:700;font-size:12px;color:#f8fafc">${escapeHtml(v.name)}</div>
                <div style="font-size:10px;color:#94a3b8;margin-bottom:6px">${escapeHtml(v.district)}, ${escapeHtml(v.state)} · Synthetic Demo</div>
                <div style="display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:11px;margin-bottom:5px">
                  <span style="color:#94a3b8">Exposure:</span><strong style="color:${vCol}">${escapeHtml(v.cyclone_exposure_level)}</strong>
                  <span style="color:#94a3b8">Est. Population:</span><strong>${v.estimated_population.toLocaleString()}</strong>
                  <span style="color:#94a3b8">Evac. Demand:</span><strong style="color:#38bdf8">${v.estimated_evac_requirement.toLocaleString()}</strong>
                  <span style="color:#94a3b8">Priority:</span><strong>P${v.evacuation_priority}</strong>
                </div>
                ${
                  primaryAlloc
                    ? `<div style="padding-top:4px;border-top:1px solid #334155;font-size:10px;color:#38bdf8">Assigned Shelter: <strong>${escapeHtml(primaryAlloc.shelter_name)}</strong><br/>Road route selected on map.</div>`
                    : `<div style="padding-top:4px;border-top:1px solid #334155;font-size:10px;color:#fca5a5">No open shelter assigned (capacity shortage).</div>`
                }
              </div>`,
            )
            .addTo(layers.evacRoutes)
        }
      }

      for (const sh of filteredShelters.slice(0, 80)) {
        const bed = getBedStatus({
          totalBeds: sh.total_beds ?? sh.capacity,
          occupiedBeds: sh.occupied_beds ?? sh.assigned_occupancy,
          operationalStatus: sh.operational_status,
        })
        const bg = bed.hex
        const assignedList = villagesByShelter.get(sh.id) ?? []
        const assignedHtml =
          assignedList.length > 0
            ? `<div style="margin-top:6px;padding-top:5px;border-top:1px solid #334155">
                <div style="font-size:10px;font-weight:700;color:#cbd5e1;margin-bottom:2px">Assigned Villages (${assignedList.length})</div>
                ${assignedList
                  .map(
                    (it) =>
                      `<div style="display:flex;justify-content:space-between;font-size:10px;gap:6px"><span style="color:#e2e8f0">${escapeHtml(it.village_name)}</span><strong style="color:#38bdf8">${it.evacuees}</strong></div>`,
                  )
                  .join('')}
              </div>`
            : `<div style="margin-top:5px;font-size:10px;color:#94a3b8;font-style:italic">No incoming villages assigned</div>`
        const popupHtml = `<div style="min-width:225px">
          <div style="font-weight:700;font-size:12px;color:#f8fafc">${escapeHtml(sh.name)}</div>
          <div style="font-size:10px;color:#94a3b8;margin-bottom:6px">${escapeHtml(sh.district)}, ${escapeHtml(sh.state)} · ${escapeHtml(sh.is_verified_override ? 'Admin Verified' : 'Synthetic Demo')}</div>
          <div style="display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:11px">
            <span style="color:#94a3b8">Status:</span><strong style="color:${bg}">${escapeHtml(bed.label)} (${bed.color})</strong>
            <span style="color:#94a3b8">Total Beds:</span><strong>${bed.totalBeds.toLocaleString()}</strong>
            <span style="color:#94a3b8">Occupied:</span><strong style="color:${bg}">${bed.occupiedBeds.toLocaleString()} (${bed.occupancyPct}%)</strong>
            <span style="color:#94a3b8">Available:</span><strong style="color:${bed.availableBeds === 0 ? '#ef4444' : '#6ee7b7'}">${bed.availableBeds.toLocaleString()}</strong>
            ${sh.capacity_shortage > 0 ? `<span style="color:#fca5a5">Shortage:</span><strong style="color:#ef4444">${sh.capacity_shortage.toLocaleString()}</strong>` : ''}
          </div>
          ${assignedHtml}
        </div>`

        if (evacuationMode) {
          L.marker([sh.lat, sh.lng], {
            pane: 'evacMarkersPane',
            icon: L.divIcon({
              className: '',
              html: `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:5px;background:#0f172a;border:2px solid ${bg};color:${bg};font-weight:700;font-size:10px;box-shadow:0 2px 6px rgba(0,0,0,0.6)">S</div>`,
              iconSize: [22, 22],
              iconAnchor: [11, 11],
            }),
          })
            .bindPopup(popupHtml)
            .addTo(layers.evacRoutes)
        } else {
          L.circleMarker([sh.lat, sh.lng], {
            pane: 'evacMarkersPane',
            radius: 4.5,
            color: '#0f172a',
            weight: 1.2,
            fillColor: bg,
            fillOpacity: 0.98,
          })
            .bindTooltip(
              `<strong>${escapeHtml(sh.name)}</strong><br/>${bed.label}: ${bed.occupiedBeds} / ${bed.totalBeds} beds`,
              { className: 'cg-tooltip', direction: 'top' },
            )
            .bindPopup(popupHtml)
            .addTo(layers.evacRoutes)
        }
      }
    }
  }, [status, syncPlan, showCone, showTrack, showEvacRoutes, evacuationMode, focusState, selectedRouteKey, roadRoutesMap, selectedRouteOptionIdx, routeFilter])

  // Render ALL-INDIA 2,256 shelters & 2,256 routes on high-speed Canvas (ADMIN view ONLY)
  useEffect(() => {
    const layers = layersRef.current
    const renderer = canvasRendererRef.current
    if (!layers || !renderer) return
    layers.nationalLayer.clearLayers()
    if (!nationalMapData || !showEvacRoutes) return

    const stFilter = focusState && focusState !== 'ALL' ? focusState.toLowerCase() : null

    for (const rt of nationalMapData.routes) {
      const [lat1, lng1, lat2, lng2, rstatus, rname, rstate, rdist, dKm, tMin, vName, shName] = rt
      if (stFilter && rstate.toLowerCase() !== stFilter) continue
      const cat: Exclude<RouteFilterMode, 'all'> =
        rstatus === 'CLOSED' ? 'closed' : rstatus === 'HIGH_RISK' ? 'high_risk' : 'available'
      if (routeFilter !== 'all' && routeFilter !== cat) continue
      const col =
        cat === 'closed'
          ? ROUTE_STATUS_COLORS.closed
          : cat === 'high_risk'
            ? ROUTE_STATUS_COLORS.highRisk
            : ROUTE_STATUS_COLORS.available
      L.polyline(
        [
          [lat1, lng1],
          [lat2, lng2],
        ],
        {
          renderer,
          pane: 'evacRoutesPane',
          color: col,
          weight: stFilter ? 2.6 : 1.7,
          dashArray: cat === 'closed' ? '4 4' : undefined,
          opacity: stFilter ? 0.88 : 0.72,
        },
      )
        .bindTooltip(
          `<div>
            <strong>${escapeHtml(rname)}</strong><br/>
            <span style="color:${cat === 'closed' ? '#fca5a5' : cat === 'high_risk' ? '#fdba74' : '#6ee7b7'};font-weight:700">${escapeHtml(rstatus)}</span> · ${dKm} km · ${tMin} min<br/>
            ${escapeHtml(vName)} → ${escapeHtml(shName)}<br/>
            <span style="color:#94a3b8;font-size:10px">${escapeHtml(rdist)}, ${escapeHtml(rstate)} · All-India Demo</span>
          </div>`,
          { className: 'cg-tooltip', sticky: true },
        )
        .addTo(layers.nationalLayer)
    }

    for (const sh of nationalMapData.shelters) {
      const [, name, state, district, lat, lng, totalBeds, occBeds, availBeds, statusColor] = sh
      if (stFilter && state.toLowerCase() !== stFilter) continue
      const dotHex =
        statusColor === 'RED'
          ? '#ef4444'
          : statusColor === 'YELLOW'
            ? '#eab308'
            : statusColor === 'GREY'
              ? '#94a3b8'
              : '#10b981'
      L.circleMarker([lat, lng], {
        renderer,
        pane: 'evacRoutesPane',
        radius: stFilter ? 4.8 : 3.2,
        color: '#0f172a',
        weight: 0.9,
        fillColor: dotHex,
        fillOpacity: 0.92,
      })
        .bindPopup(
          `<div style="min-width:210px">
            <div style="font-weight:700;font-size:12px;color:#f8fafc">${escapeHtml(name)}</div>
            <div style="font-size:10px;color:#94a3b8;margin-bottom:5px">${escapeHtml(district)}, ${escapeHtml(state)} · All-India Demo</div>
            <div style="display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:11px">
              <span style="color:#94a3b8">Status:</span><strong style="color:${dotHex}">${escapeHtml(statusColor)}</strong>
              <span style="color:#94a3b8">Total Beds:</span><strong>${totalBeds.toLocaleString()}</strong>
              <span style="color:#94a3b8">Occupied:</span><strong>${occBeds.toLocaleString()}</strong>
              <span style="color:#94a3b8">Available:</span><strong style="color:${availBeds > 0 ? '#34d399' : '#f87171'}">${availBeds.toLocaleString()}</strong>
            </div>
          </div>`,
        )
        .addTo(layers.nationalLayer)
    }
  }, [nationalMapData, showEvacRoutes, focusState, routeFilter])

  // Render zoom-aware REAL geographical labels (states, districts & exposed settlements) with high-contrast halos
  useEffect(() => {
    const layers = layersRef.current
    if (!layers) return
    layers.geoLabels.clearLayers()

    // 1. Real State Labels at polygon centroids (visible at national & regional zooms)
    if (showStates && stateBoundaries && currentZoom <= 8) {
      const targetState = focusState && focusState !== 'ALL' ? focusState.toLowerCase() : null
      for (const feat of stateBoundaries.features) {
        const stName = String(feat?.properties?.state ?? '').trim()
        if (!stName) continue
        if (targetState && stName.toLowerCase() !== targetState) continue
        try {
          const center = L.geoJSON(feat).getBounds().getCenter()
          if (!Number.isFinite(center.lat) || !Number.isFinite(center.lng)) continue
          L.marker([center.lat, center.lng], {
            pane: 'geoLabelsPane',
            interactive: false,
            icon: L.divIcon({
              className: '',
              html: `<div style="transform:translate(-50%,-50%);white-space:nowrap;font-size:${currentZoom <= 5 ? 10 : 11}px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#f8fafc;background:rgba(2,6,23,0.68);border:1px solid rgba(148,163,184,0.45);padding:1px 6px;border-radius:4px;text-shadow:0 1px 2px #020617">${escapeHtml(stName)}</div>`,
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            }),
          }).addTo(layers.geoLabels)
        } catch {
          // skip malformed geometry
        }
      }
    }

    // 2. Real District Labels — subtle & non-cluttering (only when zoomed to zoom >= 8)
    if (showDistricts && currentZoom >= 8) {
      const targetState = focusState && focusState !== 'ALL' ? focusState.toLowerCase() : null
      const districtsToLabel = status.districts
        .filter((d) => !targetState || d.state.toLowerCase() === targetState)
        .filter((d) => currentZoom >= 9 || d.risk_level !== 'LOW')
        .slice(0, currentZoom >= 9 ? 40 : 20)
      for (const d of districtsToLabel) {
        L.marker([d.lat, d.lng], {
          pane: 'geoLabelsPane',
          interactive: false,
          icon: L.divIcon({
            className: '',
            html: `<div style="transform:translate(-50%,-50%);white-space:nowrap;font-size:9px;font-weight:500;letter-spacing:0.02em;color:rgba(226,232,240,0.88);background:rgba(15,23,42,0.46);border:1px solid rgba(148,163,184,0.22);padding:0px 4px;border-radius:3px">${escapeHtml(d.district)}</div>`,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
        }).addTo(layers.geoLabels)
      }
    }

    // 3. Real Village / Settlement Labels — ONLY when zoomed close (zoom >= 9); otherwise shown on hover tooltip
    if (syncPlan && currentZoom >= 9) {
      const targetState = focusState && focusState !== 'ALL' ? focusState.toLowerCase() : null
      const vList = syncPlan.villages
        .filter((v) => !targetState || v.state.toLowerCase() === targetState)
        .slice(0, 32)
      for (const v of vList) {
        L.marker([v.lat, v.lng], {
          pane: 'geoLabelsPane',
          interactive: false,
          icon: L.divIcon({
            className: '',
            html: `<div style="transform:translate(-50%,10px);white-space:nowrap;font-size:10px;font-weight:600;color:#fef3c7;background:rgba(2,6,23,0.78);border:1px solid rgba(251,191,36,0.4);padding:0px 5px;border-radius:3px;box-shadow:0 1px 4px rgba(0,0,0,0.55)">${escapeHtml(v.name)}</div>`,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
        }).addTo(layers.geoLabels)
      }
    }
  }, [stateBoundaries, status.districts, syncPlan, showStates, showDistricts, focusState, currentZoom])

  // Fit map bounds cleanly to the complete selected OSRM road route when triggered
  useEffect(() => {
    if (!fitRouteTrigger || !selectedRouteKey) return
    const map = mapRef.current
    if (!map) return
    const opts = roadRoutesMap[selectedRouteKey]
    const active = opts?.[Math.min(selectedRouteOptionIdx, (opts?.length ?? 1) - 1)]
    const pts = active?.geometry
    if (pts && pts.length >= 2) {
      try {
        const b = L.latLngBounds(pts)
        if (b.isValid()) map.fitBounds(b.pad(0.22), { animate: true, maxZoom: 14 })
      } catch {
        // ignore invalid bounds
      }
    }
  }, [fitRouteTrigger, selectedRouteKey, roadRoutesMap, selectedRouteOptionIdx])

  // Auto-fit bounds when focusState changes (supports zooming directly to any of the 10 states)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!focusState || focusState === 'ALL') {
      map.setView(INDIA_CENTER, INDIA_ZOOM, { animate: true })
      return
    }
    if (!stateBoundaries) return
    const targetFeature = stateBoundaries.features.find(
      (f) => String(f?.properties?.state ?? '').toLowerCase() === focusState.toLowerCase(),
    )
    if (!targetFeature) return
    try {
      const bounds = L.geoJSON(targetFeature).getBounds()
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.18), { animate: true, maxZoom: 8 })
      }
    } catch {
      // Ignore malformed geometry
    }
  }, [focusState, stateBoundaries])

  const resetView = () => {
    if (focusState && focusState !== 'ALL' && stateBoundaries) {
      const targetFeature = stateBoundaries.features.find(
        (f) => String(f?.properties?.state ?? '').toLowerCase() === focusState.toLowerCase(),
      )
      if (targetFeature) {
        const bounds = L.geoJSON(targetFeature).getBounds()
        if (bounds.isValid()) {
          mapRef.current?.fitBounds(bounds.pad(0.18), { animate: true, maxZoom: 8 })
          return
        }
      }
    }
    mapRef.current?.setView(INDIA_CENTER, INDIA_ZOOM, { animate: true })
  }

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
      <div
        ref={containerRef}
        className="h-full w-full"
        style={{ minHeight: typeof minHeight === 'number' ? `${minHeight}px` : minHeight }}
      />

      {/* Layer Controls */}
      <div className="pointer-events-auto absolute top-3 left-3 z-[400] max-w-[calc(100%-24px)] flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/90 px-2 py-1.5 shadow-xl backdrop-blur-md">
        <Layers className="h-3.5 w-3.5 text-sky-400 mr-0.5" />
        {[
          { label: 'Districts', active: showDistricts, toggle: () => setShowDistricts((v) => !v) },
          { label: 'States', active: showStates, toggle: () => setShowStates((v) => !v) },
          { label: 'Track', active: showTrack, toggle: () => setShowTrack((v) => !v) },
          { label: 'Cone', active: showCone, toggle: () => setShowCone((v) => !v) },
          { label: 'Routes', active: showEvacRoutes, toggle: () => setShowEvacRoutes((v) => !v) },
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
        {evacuationMode && (
          <>
            <div className="mx-0.5 h-3.5 w-px bg-slate-700" />
            {([
              { id: 'all', label: 'All Routes' },
              { id: 'available', label: 'Safest / Available' },
              { id: 'high_risk', label: 'High-Risk' },
              { id: 'closed', label: 'Closed' },
            ] as const).map((rf) => (
              <button
                key={rf.id}
                type="button"
                onClick={() => setRouteFilter(rf.id)}
                className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-medium border transition-colors ${
                  routeFilter === rf.id
                    ? rf.id === 'available'
                      ? 'bg-emerald-700 border-emerald-400 text-white'
                      : rf.id === 'high_risk'
                        ? 'bg-orange-700 border-orange-400 text-white'
                        : rf.id === 'closed'
                          ? 'bg-red-800 border-red-400 text-white'
                          : 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {rf.label}
              </button>
            ))}
          </>
        )}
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
            const targetAlloc = selectedRouteKey && syncPlan
              ? syncPlan.allocations.find((a) => `${a.village_id}->${a.shelter_id}` === selectedRouteKey)
              : null
            const targetVillage = targetAlloc && syncPlan
              ? syncPlan.villages.find((v) => v.id === targetAlloc.village_id)
              : null
            if (targetVillage) {
              setBaseStyle('osm')
              mapRef.current?.flyTo([targetVillage.lat, targetVillage.lng], 16, { animate: true })
              setStreetViewTarget({
                lat: targetVillage.lat,
                lng: targetVillage.lng,
                label: targetVillage.name,
              })
            } else if (center) {
              setStreetViewTarget({
                lat: center.lat,
                lng: center.lng,
                label: focusState && focusState !== 'ALL' ? focusState : 'Selected Map Center',
              })
            }
          }}
          className={`cursor-pointer inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition-colors ${
            streetViewTarget
              ? 'border-sky-400 bg-sky-500/25 text-sky-200'
              : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
          }`}
          title="Open inline Street View inside this map (click any map point to update)"
        >
          <Eye className="h-3 w-3" /> Street View
        </button>
        <button
          type="button"
          onClick={resetView}
          className="cursor-pointer rounded border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:text-white"
          title="Reset view"
        >
          <RotateCcw className="h-3 w-3" />
        </button>
      </div>

      {streetViewTarget && (
        <StreetViewModal
          inline
          lat={streetViewTarget.lat}
          lng={streetViewTarget.lng}
          label={streetViewTarget.label}
          onZoomToStreet={() => {
            setBaseStyle('osm')
            mapRef.current?.flyTo([streetViewTarget.lat, streetViewTarget.lng], 17, { animate: true })
          }}
          onResetTerrain={() => {
            setBaseStyle('terrain')
            resetView()
          }}
          onClose={() => setStreetViewTarget(null)}
        />
      )}

      {/* Mode Badge docked cleanly in bottom-right above attribution so top filter toolbar NEVER overlaps */}
      {tileWarning && (
        <div className="pointer-events-none absolute top-14 left-3 z-[400] rounded-md border border-amber-500/40 bg-amber-950/90 px-2.5 py-1 text-[10px] text-amber-200">
          {tileWarning}
        </div>
      )}
      <div className="pointer-events-none absolute bottom-12 right-12 z-[390] hidden sm:flex flex-col items-end gap-1">
        <div
          className={`rounded-md border px-2 py-0.5 text-[10px] font-bold shadow-md ${
            status.is_demo_mode
              ? 'border-amber-500/50 bg-amber-950/92 text-amber-300'
              : 'border-emerald-500/50 bg-emerald-950/92 text-emerald-300'
          }`}
        >
          {status.is_demo_mode ? 'DEMONSTRATION MODE — SYNTHETIC / REPLAY' : 'LIVE IMD API FEED'}
        </div>
        <div className="rounded-md border border-slate-800/80 bg-slate-950/88 px-2 py-0.5 text-[10px] text-slate-300 shadow">
          {status.risk_summary.total_states >= 30 ? '28 States · 8 UTs' : `${status.risk_summary.total_states} State/UT`} · {status.risk_summary.total_districts} Districts · Auto Risk
        </div>
      </div>

      {/* Legend */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-800/90 bg-slate-950/90 px-2.5 py-1.5 text-[10px] text-slate-300 shadow-lg backdrop-blur-md">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> LOW
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-yellow-500" /> MODERATE
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-orange-500" /> HIGH
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-red-500" /> VERY HIGH
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4 rounded bg-sky-500" /> Observed
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-red-500" /> Forecast
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-purple-500/35 border border-purple-400" /> Cone
        </span>
        {evacuationMode && (
          <>
            <span className="inline-flex items-center gap-1">
              <span className="h-1 w-4 rounded bg-emerald-700 border border-white/70" /> Available
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1 w-4 border-t-[3px] border-dashed border-cyan-600" /> Filled→Empty (Safe)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1 w-4 border-t-[3px] border-dashed border-orange-600" /> Filled→Empty (Risky)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1 w-4 border-t-[3px] border-dashed border-red-700" /> Closed
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1 w-4 rounded bg-orange-700 border border-white/70" /> High-Risk
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1 w-4 border-t-2 border-dashed border-slate-500" /> Unverified
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-orange-500 border border-white/80" /> Village
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-slate-900 border border-emerald-500 text-[8px] font-bold text-emerald-400">S</span> Shelter
            </span>
          </>
        )}
      </div>
    </div>
  )
}
