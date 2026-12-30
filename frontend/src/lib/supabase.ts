import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { OptimizationPlan, ReliefReport, SavedRunRecord } from './types'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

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

  if (supabase) {
    const { data, error } = await supabase
      .from('evacuation_runs')
      .insert({
        ...payload,
        assignments: plan.assignments,
        relief_summary: relief ?? null,
      })
      .select(
        'id, scenario_name, solver_used, demand_multiplier, closed_road_ids, flooded_road_ids, total_evac_target, total_assigned, total_unassigned, avg_travel_min, created_at',
      )
      .single()
    if (!error && data) {
      return { storage: 'supabase', record: data as SavedRunRecord }
    }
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
  if (supabase) {
    const { data, error } = await supabase
      .from('evacuation_runs')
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
