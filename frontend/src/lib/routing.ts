const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').trim().replace(/\/+$/, '')

export type RouteMode = 'safest' | 'shortest'

export interface RoadRouteOption {
  id: string
  rank_label: string
  origin_kind: string
  geometry: [number, number][]
  start_coords: [number, number]
  dest_coords: [number, number]
  distance_km: number
  travel_min: number
  base_travel_min: number
  segment_count: number
  hazard_score: number
  hazard_level: 'HIGH' | 'MODERATE' | 'LOW' | 'UNKNOWN' | string
  flood_exposure: 'HIGH' | 'MODERATE' | 'LOW' | 'UNKNOWN' | string
  min_cyclone_dist_km: number | null
  safety_verified: boolean
  is_blocked: boolean
  road_status: 'CLEAR' | 'FLOOD_RISK' | 'BLOCKED' | string
  composite_safety_cost: number
  is_shortest: boolean
  is_safest: boolean
  is_recommended: boolean
  is_road_network: boolean
  reason: string
}

export interface RoadRoutingResponse {
  routing_status: 'osrm_live' | 'osrm_cached' | 'unavailable' | string
  is_road_network: boolean
  provider: string
  mode: RouteMode
  error: string | null
  routes: RoadRouteOption[]
  recommended_index: number | null
  replanning_note: string | null
}

export async function fetchRoadRoutes(
  params: {
    origin_lat: number
    origin_lng: number
    dest_lat: number
    dest_lng: number
    mode: RouteMode
    cyclone_lat?: number | null
    cyclone_lng?: number | null
    wind_kmh?: number
    state?: string | null
    district?: string | null
    blocked_corridors?: string[]
    flooded_corridors?: string[]
  },
  token?: string | null,
): Promise<RoadRoutingResponse> {
  const path = token ? '/api/rbac/routing/routes' : '/api/routing/routes'
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(params),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(String((data as { detail?: string }).detail ?? `Routing failed (${res.status})`))
  }
  return data as RoadRoutingResponse
}
