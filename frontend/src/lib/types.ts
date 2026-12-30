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
  database?: {
    mode: string
    supabase_read_configured: boolean
    supabase_write_configured: boolean
    tables: string[]
  }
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

// === Automatic India Cyclone Tracking & Dynamic State/District Risk ===

export type CycloneRiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'VERY HIGH'

export interface CycloneTrackPoint {
  timestamp: string
  label: string
  hour_offset: number
  lat: number
  lng: number
  wind_kmh: number
  pressure_hpa: number
  rainfall_mm_24h: number
  uncertainty_km: number
  category: string
  phase: 'observed' | 'forecast' | string
}

export interface CycloneStateRisk {
  state: string
  is_coastal_state: boolean
  district_count: number
  exposure_score: number
  max_district_score: number
  risk_level: CycloneRiskLevel
  risk_color: string
  official_warning_level: CycloneRiskLevel | null
  is_official_warning: boolean
  high_or_very_high_districts: number
  risk_breakdown: Record<CycloneRiskLevel, number>
  nearest_track_km: number
  max_estimated_wind_kmh: number
  max_estimated_rainfall_mm: number
  top_districts: {
    district: string
    risk_level: CycloneRiskLevel
    exposure_score: number
    distance_to_track_km: number
  }[]
}

export interface CycloneDistrictRisk {
  id: string
  district: string
  state: string
  dt_code: string
  lat: number
  lng: number
  is_coastal: boolean
  distance_to_eye_km: number
  distance_to_track_km: number
  in_uncertainty_cone: boolean
  estimated_wind_kmh: number
  estimated_rainfall_mm: number
  exposure_score: number
  calculated_risk_level: CycloneRiskLevel
  official_warning_level: CycloneRiskLevel | null
  official_warning_color: string | null
  official_warning_headline: string | null
  is_official_warning: boolean
  risk_level: CycloneRiskLevel
  risk_color: string
}

export interface CycloneWarningBulletin {
  id: string
  source: 'imd_official' | 'demo_simulation' | string
  is_official: boolean
  severity: 'critical' | 'warning' | 'info'
  title: string
  detail: string
  timestamp: string
}

export interface CycloneScenarioMeta {
  id: string
  name: string
  kind: 'synthetic' | 'historical_replay' | string
  basin: string
  description: string
  source_label: string
  has_landfall: boolean
}

export interface CycloneStatusPayload {
  mode: 'live_imd' | 'demo' | string
  is_demo_mode: boolean
  scenario_id: string
  scenario_kind: string
  cyclone_name: string
  source_label: string
  live_fallback_reason: string | null
  last_updated: string
  poll_interval_seconds: number
  current_position: CycloneTrackPoint
  movement: {
    direction_deg: number
    direction_compass: string
    speed_kmh: number
  }
  landfall: {
    region: string
    eta_label: string
    hour_offset: number
    lat: number
    lng: number
    timestamp: string
  } | null
  observed_track: CycloneTrackPoint[]
  forecast_track: CycloneTrackPoint[]
  timeline: CycloneTrackPoint[]
  cone_polygon: [number, number][]
  cone_source: string
  comparison: {
    scenario_id: string
    name: string
    observed_track: CycloneTrackPoint[]
    forecast_track: CycloneTrackPoint[]
  } | null
  warnings: CycloneWarningBulletin[]
  risk_summary: {
    total_states: number
    total_districts: number
    exposed_states: number
    high_risk_states: number
    very_high_districts: number
    high_districts: number
    moderate_districts: number
    low_districts: number
    official_warning_districts: number
  }
  states: CycloneStateRisk[]
  districts: CycloneDistrictRisk[]
  top_high_risk_districts: CycloneDistrictRisk[]
  mangaluru_impact: {
    affected_village_count: number
    exposed_shelter_count: number
    total_exposed_population: number
    total_evac_target_exposed: number
    affected_villages: {
      id: string
      name: string
      population: number
      evac_target: number
      distance_to_eye_km: number
      distance_to_track_km: number
      exposure_level: CycloneRiskLevel
    }[]
    exposed_shelters: {
      id: string
      name: string
      capacity: number
      distance_to_track_km: number
    }[]
    suggested_demand_multiplier: number
    recommendations: string[]
  }
  imd_status: {
    base_url: string
    credentials_configured: boolean
    api_key_set: boolean
    jwt_token_set: boolean
    poll_interval_seconds: number
    portal_url: string
    endpoints: Record<string, string>
    setup_requirements: string[]
    last_errors: Record<string, string>
    last_success_by_endpoint: Record<string, string>
    cached_endpoints: string[]
  }
}

// === Intelligent Decision-Support & 3-Way Benchmarking ===

export interface OptimizationRecommendation {
  id: string
  category: 'priority' | 'routing' | 'capacity' | 'shelter' | 'replanning' | 'relief' | 'nominal' | string
  severity: 'critical' | 'warning' | 'info'
  title: string
  detail: string
  action_label: string
}

export interface ReliefDispatchItem {
  from_source: string
  to_shelter: string
  item_key: string
  item_label: string
  unit: string
  quantity: number
  source_type: 'surplus_shelter' | 'central_depot' | string
}

export interface PlanChangeExplanation {
  eta_delta_min: number
  cost_delta: number
  unassigned_delta: number
  newly_closed_roads: string[]
  newly_flooded_roads: string[]
  offline_shelters: string[]
  reassigned_count: number
  reassigned_villages: {
    village_id: string
    village_name: string
    previous_shelters: string
    new_shelters: string
    reason: string
  }[]
  summary: string
}

export interface CompletionTimeMetrics {
  estimated_completion_min: number
  estimated_completion_hours: number
  bottleneck_roads: {
    road_id: string
    road_name: string
    evacuees_routed: number
    capacity_veh_hr: number
    utilization_pct: number
    is_flooded: boolean
  }[]
  assumptions: string
}

export interface DecisionSupportPlanResponse {
  plan: OptimizationPlan
  completion: CompletionTimeMetrics
  relief: ReliefReport
  relief_dispatch: {
    inventory_source: string
    shortage_count: number
    shortages: {
      shelter_id: string
      shelter_name: string
      item_key: string
      item_label: string
      unit: string
      required: number
      available: number
      shortage: number
    }[]
    recommended_dispatches: ReliefDispatchItem[]
  }
  recommendations: OptimizationRecommendation[]
  change_explanation: PlanChangeExplanation | null
}

export interface ThreeWayBenchmarkResponse {
  rows: {
    method: string
    category: 'classical_heuristic' | 'classical_exact' | 'quantum_simulator' | string
    scope: string
    total_travel_cost: number | null
    completion_time_min: number | null
    capacity_compliant: boolean
    unassigned: number
    compute_time_ms: number | null
    notes: string
  }[]
  cost_savings_vs_greedy_pct: number
  risk_reduction_vs_greedy_pct: number
  quantum_result: QuantumResult
  final_validated_solver: string
  honesty_note: string
}

// === Central Multi-State Synchronized Plan (Villages + Shelters + Evacuation + Relief) ===

export interface SyncVillageRecord {
  id: string
  name: string
  state: string
  district: string
  lat: number
  lng: number
  is_coastal: boolean
  estimated_population: number
  estimated_children: number
  estimated_elderly: number
  estimated_disabled: number | null
  district_census_2011_pop?: number | null
  census_year?: number | null
  population_source?: string
  is_historical_baseline?: boolean
  evacuation_formula?: string
  cyclone_exposure_level: CycloneRiskLevel
  risk_category?: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' | string
  exposure_score?: number
  official_warning_level?: CycloneRiskLevel | null
  is_official_warning?: boolean
  wind_exposure?: string
  rainfall_exposure?: string
  flood_exposure: string
  distance_to_track_km: number
  estimated_wind_kmh?: number
  estimated_rainfall_mm?: number
  estimated_evac_requirement: number
  evacuation_priority: number
  source_category: 'official' | 'derived_estimate' | 'synthetic_demo' | 'verified_admin' | string
  data_badge?: string
  is_verified_override?: boolean
  estimation_method: string
  last_updated: string
}

export interface SyncShelterRecord {
  id: string
  name: string
  state: string
  district: string
  lat: number
  lng: number
  capacity: number
  operational_status: string
  verified_occupancy?: number
  assigned_incoming?: number
  assigned_occupancy: number
  remaining_capacity: number
  utilization_pct: number
  capacity_shortage: number
  district_demand?: number
  total_beds?: number
  occupied_beds?: number
  available_beds?: number
  occupancy_pct?: number
  bed_status?: 'AVAILABLE' | 'NEARING_CAPACITY' | 'FULL' | 'UNAVAILABLE' | string
  bed_status_color?: 'GREEN' | 'YELLOW' | 'RED' | 'GREY' | string
  bed_status_hex?: string
  bed_status_label?: string
  is_verified_override?: boolean
  source_category: 'official' | 'derived_estimate' | 'synthetic_demo' | 'verified_admin' | string
  estimation_method: string
  last_updated: string
}

export interface SyncReliefRow {
  shelter_id: string
  shelter_name: string
  state: string
  district: string
  assigned_evacuees: number
  food_required: number
  food_available: number
  food_shortage: number
  food_surplus: number
  water_required: number
  water_available: number
  water_shortage: number
  water_surplus: number
  medical_required: number
  medical_available: number
  medical_shortage: number
  medical_surplus: number
  inventory_source: string
}

export interface SynchronizedPlanPayload {
  sync_version: number
  run_id: string
  last_updated: string
  scenario_id: string
  scenario_name: string
  data_source: string
  is_demo_mode: boolean
  estimation_status: string
  requires_human_approval: boolean
  approval_notice: string
  census_summary?: {
    census_year: number
    source_url: string
    tables_url: string
    direct_api_available: boolean
    record_count: number
    states_covered: string[]
    last_cached_at?: string | null
    disclaimer?: string
  }
  summary: {
    affected_states_count: number
    affected_states: string[]
    affected_districts_count: number
    affected_villages_count: number
    estimated_population_at_risk: number
    estimated_evacuees: number
    shelter_count: number
    total_shelter_capacity: number
    shelter_demand: number
    assigned_evacuees: number
    unassigned_evacuees: number
    evacuation_progress_pct?: number
    capacity_shortage: number
    food_required: number
    water_required: number
    medical_required: number
  }
  villages: SyncVillageRecord[]
  shelters: SyncShelterRecord[]
  allocations: {
    village_id: string
    village_name: string
    shelter_id: string
    shelter_name: string
    state: string
    district: string
    assigned_evacuees: number
    priority: number
    distance_km?: number
    travel_min?: number
    route_status?: string
    polyline?: [number, number][]
    source_category: string
  }[]
  relief: {
    assumptions: {
      duration_days: number
      meals_per_person_day: number
      liters_per_person_day: number
      med_kits_per_person: number
      note: string
    }
    formulas: {
      food: string
      water: string
      medical: string
    }
    totals: {
      estimated_evacuees: number
      daily_food_required?: number
      food_required: number
      food_available: number
      food_shortage: number
      food_surplus: number
      daily_water_required?: number
      water_required: number
      water_available: number
      water_shortage: number
      water_surplus: number
      medical_required: number
      medical_available: number
      medical_shortage: number
      medical_surplus: number
      blankets_required?: number
      essentials_required?: number
    }
    inventory_source: string
    per_shelter: SyncReliefRow[]
  }
  mangaluru_optimizer_active: boolean
  mangaluru_local_plan: OptimizationPlan | null
  ingestion_summary?: {
    official_live_count: number
    derived_count: number
    estimated_count: number
    synthetic_count: number
    unavailable_count: number
  }
  alerts: {
    id?: string
    category?: string
    location?: string
    severity: 'critical' | 'warning' | 'info' | string
    timestamp?: string
    reason?: string
    recommended_action?: string
    origin?: 'official_imd' | 'system_generated' | string
    source_category?: string
    title?: string
    detail?: string
  }[]
}
