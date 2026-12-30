export type Vulnerability = 'critical' | 'high' | 'moderate'
export type RiskLevel = 'low' | 'medium' | 'high'
export type SolverPreference = 'auto' | 'ortools' | 'networkx'

export interface RegionMeta {
  name: string
  center: [number, number]
  zoom: number
  cyclone_name: string
  category: string
  wind_kmh: number
  pressure_hpa: number
  landfall_eta_hours: number
  storm_surge_m: number
  advisory_note: string
}

export interface CyclonePoint {
  label: string
  lat: number
  lng: number
  wind_kmh: number
  radius_km: number
}

export interface HazardZone {
  id: string
  name: string
  severity: 'critical' | 'high'
  coords: [number, number][]
}

export interface Village {
  id: string
  name: string
  zone: string
  lat: number
  lng: number
  population: number
  evac_target: number
  vulnerable_share: number
  vulnerability: Vulnerability
  elevation_m: number
  surge_risk_m: number
  notes: string
}

export interface Shelter {
  id: string
  name: string
  type: string
  lat: number
  lng: number
  capacity: number
  current_occupancy: number
  elevation_m: number
  has_medical: boolean
  has_generator: boolean
  has_water_plant: boolean
}

export interface Junction {
  id: string
  name: string
  lat: number
  lng: number
}

export interface RoadSegment {
  id: string
  name: string
  from: string
  to: string
  distance_km: number
  travel_min: number
  risk_level: RiskLevel
  is_bridge: boolean
  coords: [number, number][]
}

export interface Scenario {
  id: string
  name: string
  description: string
  closed_road_ids: string[]
  flooded_road_ids: string[]
  demand_multiplier: number
}

export interface RegionPayload {
  meta: RegionMeta
  cyclone_track: CyclonePoint[]
  hazard_zones: HazardZone[]
  villages: Village[]
  shelters: Shelter[]
  junctions: Junction[]
  roads: RoadSegment[]
  scenarios: Scenario[]
}

export interface Assignment {
  id: string
  village_id: string
  village_name: string
  shelter_id: string
  shelter_name: string
  evacuees: number
  distance_km: number
  travel_min: number
  risk_score: number
  uses_flooded: boolean
  road_ids: string[]
  road_names: string[]
  route_nodes: string[]
  polyline: [number, number][]
  vulnerability: Vulnerability
}

export interface ShelterUtilization {
  shelter_id: string
  shelter_name: string
  capacity: number
  baseline_occupancy: number
  assigned_incoming: number
  total_occupancy: number
  available_remaining: number
  utilization_pct: number
  vulnerable_evacuees: number
  sources: { village_id: string; village_name: string; count: number }[]
  overloaded: boolean
}

export interface UnservedVillage {
  village_id: string
  village_name: string
  unassigned: number
  reason: string
}

export interface BaselineComparison {
  method: string
  total_assigned: number
  total_unassigned: number
  avg_travel_min: number
  max_travel_min: number
  total_person_km: number
  avg_risk_score: number
  total_travel_cost: number
  cost_savings_pct: number
  risk_reduction_pct: number
}

export interface OptimizationPlan {
  solver_used: string
  ortools_available: boolean
  total_evac_target: number
  total_assigned: number
  total_unassigned: number
  coverage_pct: number
  avg_travel_min: number
  max_travel_min: number
  total_person_km: number
  total_travel_cost?: number
  avg_risk_score: number
  active_routes: number
  unique_roads_used: number
  closed_road_ids: string[]
  flooded_road_ids: string[]
  assignments: Assignment[]
  unserved_villages: UnservedVillage[]
  shelter_utilization: ShelterUtilization[]
  baseline_comparison?: BaselineComparison
  warnings: string[]
  compute_time_ms: number
}

export interface ReliefItem {
  key: string
  label: string
  unit: string
  quantity: number
}

export interface ShelterReliefRow {
  shelter_id: string
  shelter_name: string
  evacuees: number
  incoming: number
  vulnerable: number
  water_liters: number
  food_meals: number
  medical_kits: number
  hygiene_kits: number
  blankets: number
  tarpaulins: number
  vulnerable_care_kits: number
  generator_fuel_l: number
}

export interface ReliefReport {
  duration_days: number
  buffer_pct: number
  active_shelters: number
  total_people_served: number
  assigned_from_villages: number
  estimated_cost_inr: number
  totals: Record<string, number>
  summary_items: ReliefItem[]
  per_shelter: ShelterReliefRow[]
  methodology_note: string
}

export interface QuantumChoice {
  village_id: string
  village_name: string
  bit: number
  shelter_id: string
  shelter_name: string
  travel_cost: number
  reachable: boolean
}

export interface QuantumState {
  bitstring: string
  counts: number
  probability: number
  cost: number
  is_optimal: boolean
  choices: QuantumChoice[]
}

export interface QuantumOption {
  village_id: string
  village_name: string
  demand: number
  opt_0: { shelter_id: string; shelter_name: string; cost: number; reachable: boolean }
  opt_1: { shelter_id: string; shelter_name: string; cost: number; reachable: boolean }
}

export interface QuantumResult {
  qiskit_available: boolean
  qiskit_version: string
  error?: string
  backend_name?: string
  algorithm?: string
  num_qubits?: number
  search_space_size?: number
  shots?: number
  circuit_depth?: number
  gate_counts?: Record<string, number>
  optimized_angles?: { gammas: number[]; betas: number[] }
  exact_optimal: { bitstring: string; cost: number; choices: QuantumChoice[] }
  best_sampled?: {
    bitstring: string
    cost: number
    counts: number
    probability: number
    choices: QuantumChoice[]
  }
  most_frequent?: { bitstring: string; cost: number; counts: number; probability: number }
  optimal_match?: boolean
  probability_of_optimal?: number
  normalized_approx_ratio?: number
  subproblem_options: QuantumOption[]
  top_states?: QuantumState[]
  circuit_ascii?: string
  closed_road_ids?: string[]
  runtime_ms?: number
  honesty_note?: string
}

export interface HealthStatus {
  status: string
  region: string
  ortools_available: boolean
  qiskit_available: boolean
  qiskit_version: string
  supabase_configured: boolean
}

export interface SavedRunRecord {
  id: string
  scenario_name: string
  solver_used: string
  demand_multiplier: number
  closed_road_ids: string[]
  flooded_road_ids: string[]
  total_evac_target: number
  total_assigned: number
  total_unassigned: number
  avg_travel_min: number
  created_at: string
}

export interface ActivityEvent {
  id: string
  type: 'optimization' | 'simulation' | 'shelter' | 'village' | 'quantum' | 'snapshot'
  title: string
  detail: string
  timestamp: string
}
