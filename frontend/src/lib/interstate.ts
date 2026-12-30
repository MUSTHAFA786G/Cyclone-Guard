import type { CycloneStatusPayload, SynchronizedPlanPayload } from './types'

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').trim().replace(/\/+$/, '')

export type InterStateStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'MORE_INFO_REQUIRED'

export interface InterStateRequestRecord {
  id: string
  requesting_state: string
  requesting_district: string
  settlement_name: string
  estimated_evacuees: number
  reason: string
  preferred_dest_state: string
  preferred_dest_district: string
  urgency_level: 'CRITICAL' | 'HIGH' | 'MODERATE'
  notes: string
  status: InterStateStatus
  requested_by: string
  reviewed_by: string | null
  review_note: string | null
  approved_destinations: {
    shelter_id: string
    shelter_name: string
    state: string
    district: string
    available_beds: number
    capacity: number
    bed_status_color: string
    distance_km: number
    travel_min: number
    food_required_3d: number
    water_required_3d: number
  }[]
  created_at: string
  reviewed_at: string | null
}

async function authJson<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(String((data as { detail?: string }).detail ?? `Request failed (${res.status})`))
  }
  return data as T
}

export async function fetchScopedCycloneStatus(
  token: string,
  params?: { scenario_id?: string | null; hour_offset?: number | null; force_refresh?: boolean },
): Promise<CycloneStatusPayload> {
  const qs = new URLSearchParams()
  if (params?.scenario_id) qs.set('scenario_id', params.scenario_id)
  if (params?.hour_offset !== undefined && params?.hour_offset !== null) {
    qs.set('hour_offset', String(params.hour_offset))
  }
  if (params?.force_refresh) qs.set('force_refresh', 'true')
  return authJson<CycloneStatusPayload>(token, `/api/rbac/cyclone/status?${qs.toString()}`)
}

export async function fetchScopedStateBoundaries(token: string): Promise<GeoJSON.FeatureCollection> {
  return authJson<GeoJSON.FeatureCollection>(token, '/api/rbac/cyclone/boundaries/states')
}

export async function fetchScopedDistrictBoundaries(token: string): Promise<GeoJSON.FeatureCollection> {
  return authJson<GeoJSON.FeatureCollection>(token, '/api/rbac/cyclone/boundaries/districts')
}

export async function fetchScopedSyncPlan(
  token: string,
  params: { scenario_id: string; hour_offset?: number | null; duration_days?: number },
): Promise<SynchronizedPlanPayload> {
  const qs = new URLSearchParams()
  qs.set('scenario_id', params.scenario_id)
  if (params.hour_offset !== undefined && params.hour_offset !== null) {
    qs.set('hour_offset', String(params.hour_offset))
  }
  if (params.duration_days) qs.set('duration_days', String(params.duration_days))
  return authJson<SynchronizedPlanPayload>(token, `/api/rbac/sync?${qs.toString()}`)
}

export async function listInterStateRequests(token: string): Promise<{ requests: InterStateRequestRecord[] }> {
  return authJson<{ requests: InterStateRequestRecord[] }>(token, '/api/rbac/interstate-requests')
}

export async function createInterStateRequest(
  token: string,
  payload: {
    requesting_state: string
    requesting_district: string
    settlement_name: string
    estimated_evacuees: number
    reason: string
    preferred_dest_state: string
    preferred_dest_district: string
    urgency_level: 'CRITICAL' | 'HIGH' | 'MODERATE'
    notes: string
  },
): Promise<{ request: InterStateRequestRecord }> {
  return authJson<{ request: InterStateRequestRecord }>(token, '/api/rbac/interstate-requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function reviewInterStateRequest(
  token: string,
  requestId: string,
  payload: {
    decision: 'APPROVED' | 'REJECTED' | 'MORE_INFO_REQUIRED'
    review_note: string
    scenario_id?: string
  },
): Promise<{ request: InterStateRequestRecord }> {
  return authJson<{ request: InterStateRequestRecord }>(
    token,
    `/api/rbac/interstate-requests/${encodeURIComponent(requestId)}/review`,
    { method: 'POST', body: JSON.stringify(payload) },
  )
}
