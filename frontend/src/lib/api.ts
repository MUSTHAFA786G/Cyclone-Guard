import type {
  CycloneScenarioMeta,
  CycloneStatusPayload,
  DecisionSupportPlanResponse,
  HealthStatus,
  OptimizationPlan,
  QuantumResult,
  RegionPayload,
  ReliefReport,
  SolverPreference,
  SynchronizedPlanPayload,
  ThreeWayBenchmarkResponse,
} from './types'

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').trim().replace(/\/+$/, '')

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    throw new Error(`API ${path} failed (${res.status})`)
  }
  return (await res.json()) as T
}

export async function fetchHealth(): Promise<HealthStatus> {
  return requestJson<HealthStatus>('/api/health')
}

export async function fetchRegion(): Promise<RegionPayload> {
  return requestJson<RegionPayload>('/api/region')
}

export interface OptimizeParams {
  closed_road_ids: string[]
  flooded_road_ids: string[]
  shelter_capacity_overrides?: Record<string, number>
  village_demand_overrides?: Record<string, number>
  village_risk_overrides?: Record<string, string>
  demand_multiplier: number
  prefer_solver: SolverPreference
  risk_weight: number
}

export async function fetchOptimize(params: OptimizeParams): Promise<OptimizationPlan> {
  return requestJson<OptimizationPlan>('/api/optimize', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

export async function fetchRelief(
  params: OptimizeParams & { duration_days: number; buffer_pct: number },
): Promise<{ relief: ReliefReport }> {
  return requestJson<{ relief: ReliefReport }>('/api/relief', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

export async function fetchQuantumDemo(params: {
  closed_road_ids: string[]
  flooded_road_ids: string[]
  shots: number
  layers: number
}): Promise<QuantumResult> {
  return requestJson<QuantumResult>('/api/quantum-demo', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

export async function fetchInventory(): Promise<{
  storage: 'supabase' | 'local'
  items: { item_key: string; stock_quantity: number }[]
}> {
  return requestJson('/api/inventory')
}

export async function fetchCycloneScenarios(): Promise<{
  scenarios: CycloneScenarioMeta[]
  imd_status: CycloneStatusPayload['imd_status']
}> {
  return requestJson('/api/cyclone/scenarios')
}

export async function fetchCycloneStatus(params?: {
  scenario_id?: string | null
  hour_offset?: number | null
  compare_scenario_id?: string | null
  prefer_live?: boolean
  force_refresh?: boolean
}): Promise<CycloneStatusPayload> {
  const qs = new URLSearchParams()
  if (params?.scenario_id) qs.set('scenario_id', params.scenario_id)
  if (params?.hour_offset !== undefined && params?.hour_offset !== null) {
    qs.set('hour_offset', String(params.hour_offset))
  }
  if (params?.compare_scenario_id) qs.set('compare_scenario_id', params.compare_scenario_id)
  if (params?.prefer_live !== undefined) qs.set('prefer_live', String(params.prefer_live))
  if (params?.force_refresh) qs.set('force_refresh', 'true')
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return requestJson<CycloneStatusPayload>(`/api/cyclone/status${suffix}`)
}

export async function fetchStateBoundaries(): Promise<GeoJSON.FeatureCollection> {
  return requestJson('/api/cyclone/boundaries/states')
}

export async function fetchDistrictBoundaries(): Promise<GeoJSON.FeatureCollection> {
  return requestJson('/api/cyclone/boundaries/districts')
}

export async function fetchDecisionSupportPlan(
  params: OptimizeParams & {
    duration_days: number
    buffer_pct: number
    previous_plan?: OptimizationPlan | null
  },
): Promise<DecisionSupportPlanResponse> {
  return requestJson<DecisionSupportPlanResponse>('/api/decision-support/plan', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

export async function fetchThreeWayBenchmark(
  params: OptimizeParams & { shots?: number; layers?: number },
): Promise<ThreeWayBenchmarkResponse> {
  return requestJson<ThreeWayBenchmarkResponse>('/api/benchmark', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

export async function postUpdateDisasterPlan(params: {
  scenario_id: string
  hour_offset?: number | null
  duration_days?: number
  meals_per_person_day?: number
  liters_per_person_day?: number
  med_kits_per_person?: number
  closed_road_ids?: string[]
  shelter_capacity_overrides?: Record<string, number>
}): Promise<SynchronizedPlanPayload> {
  return requestJson<SynchronizedPlanPayload>('/api/sync/update', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

export async function postAdminOverride(
  token: string,
  params: {
    entity_type: 'village' | 'shelter' | 'inventory'
    entity_id: string
    field: string
    value: number | string
    reason: string
    state?: string | null
    district?: string | null
    scenario_id?: string | null
    hour_offset?: number | null
  },
): Promise<{
  override: {
    entity_type: string
    entity_id: string
    field: string
    previous_value: number | string | null
    updated_value: number | string
    administrator: string
    reason: string
    timestamp: string
  }
  plan: SynchronizedPlanPayload
}> {
  return requestJson('/api/admin/override', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  })
}
