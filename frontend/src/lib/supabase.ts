import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { OptimizationPlan, ReliefReport, SavedRunRecord } from './types'

/**
 * SECURITY: Frontend uses ONLY the public anon key for optional read-only queries.
 * All database writes go through the FastAPI backend (/api/runs), where
 * SUPABASE_SERVICE_ROLE_KEY is kept strictly server-side.
 */
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').trim().replace(/\/+$/, '')

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null

const LOCAL_STORAGE_KEY = 'cycloneguard_saved_runs_v1'

export async function saveSnapshotRun(
  scenarioName: string,
  demandMultiplier: number,
  plan: OptimizationPlan,
  relief?: ReliefReport | null,
): Promise<{ storage: 'supabase' | 'local'; record: SavedRunRecord }> {
  const payload = {
    scenario_name: scenarioName,
    solver_used: plan.solver_used,
    demand_multiplier: demandMultiplier,
    closed_road_ids: plan.closed_road_ids,
    flooded_road_ids: plan.flooded_road_ids,
    total_evac_target: plan.total_evac_target,
    total_assigned: plan.total_assigned,
    total_unassigned: plan.total_unassigned,
    avg_travel_min: plan.avg_travel_min,
  }

  // Prefer secure server-side persistence via FastAPI
  try {
    const res = await fetch(`${apiBase}/api/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        max_travel_min: plan.max_travel_min,
        compute_time_ms: plan.compute_time_ms,
        relief_summary: relief ?? null,
        assignments: plan.assignments.map((a) => ({
          village_id: a.village_id,
          shelter_id: a.shelter_id,
          evacuees: a.evacuees,
          distance_km: a.distance_km,
          travel_min: a.travel_min,
          risk_score: a.risk_score,
          uses_flooded: a.uses_flooded,
          road_ids: a.road_ids,
        })),
      }),
    })
    if (res.ok) {
      const json = (await res.json()) as { storage: 'supabase' | 'local'; record: SavedRunRecord }
      return json
    }
  } catch {
    // Fall through to browser localStorage when API is unreachable
  }

  const localRecord: SavedRunRecord = {
    id: crypto.randomUUID(),
    ...payload,
    created_at: new Date().toISOString(),
  }
  const existing = loadLocalRuns()
  const updated = [localRecord, ...existing].slice(0, 12)
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated))
  return { storage: 'local', record: localRecord }
}

function loadLocalRuns(): SavedRunRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as SavedRunRecord[]) : []
  } catch {
    return []
  }
}

export async function fetchRecentRuns(): Promise<{
  storage: 'supabase' | 'local'
  runs: SavedRunRecord[]
}> {
  try {
    const res = await fetch(`${apiBase}/api/runs?limit=12`)
    if (res.ok) {
      const json = (await res.json()) as { storage: 'supabase' | 'local'; runs: SavedRunRecord[] }
      return json
    }
  } catch {
    // Fall through to optional anon read or localStorage
  }

  if (supabase) {
    const { data, error } = await supabase
      .from('optimization_runs')
      .select(
        'id, scenario_name, solver_used, demand_multiplier, closed_road_ids, flooded_road_ids, total_evac_target, total_assigned, total_unassigned, avg_travel_min, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(12)
    if (!error && data) {
      return { storage: 'supabase', runs: data as SavedRunRecord[] }
    }
  }

  return { storage: 'local', runs: loadLocalRuns() }
}
