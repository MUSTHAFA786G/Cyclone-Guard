import type {
  HealthStatus,
  OptimizationPlan,
  QuantumResult,
  RegionPayload,
  ReliefReport,
  SolverPreference,
} from './types'

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ''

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
