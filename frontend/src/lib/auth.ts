const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').trim().replace(/\/+$/, '')
const TOKEN_KEY = 'cycloneguard_auth_token_v1'

export type UserRole =
  | 'SUPER_ADMIN'
  | 'STATE_AUTHORITY'
  | 'DISTRICT_AUTHORITY'
  | 'FIELD_OFFICER'

export interface AuthUser {
  id: string
  username: string
  email: string
  name: string
  role: UserRole
  state: string | null
  district: string | null
  shelter_ids: string[]
  default_scenario?: string
  jurisdiction_label: string
  is_demo_account: boolean
}

export interface DemoAccountMeta {
  username: string
  email: string
  name: string
  role: UserRole
  state: string | null
  district: string | null
  default_scenario?: string
  jurisdiction_label: string
  is_demo_account: boolean
}

export interface AuditLogEntry {
  id: string
  timestamp: string
  actor_email: string
  actor_role: string
  state: string | null
  district: string | null
  action: string
  resource: string
  detail: string
}

export type FieldReportType = 'shelter_update' | 'road_status' | 'relief_distribution'

export interface FieldReportEntry {
  id: string
  report_type?: FieldReportType
  submitted_by: string
  submitted_by_name?: string
  submitted_by_role: string
  state: string
  district: string
  location_label?: string
  shelter_id?: string | null
  shelter_name: string
  shelter_status?: 'operational' | 'closed' | 'unavailable' | 'unverified' | string
  verified_occupancy: number
  food_stock_meals: number
  water_stock_liters: number
  road_name?: string | null
  road_status?: 'OPEN' | 'HIGH_RISK' | 'FLOODED' | 'CLOSED' | string | null
  food_distributed_meals?: number
  water_distributed_liters?: number
  medical_distributed_kits?: number
  condition_note: string
  status: 'pending_review' | 'approved' | 'rejected' | 'more_info_required' | string
  verification_status?: string
  reviewed_by: string | null
  review_note?: string | null
  reviewed_at?: string | null
  created_at: string
}

export type OperationalRequestType =
  | 'CAPACITY_EXPANSION'
  | 'CROSS_DISTRICT_RELIEF'
  | 'EMERGENCY_RESOURCE'
  | 'ROAD_CLOSURE_ALERT'

export interface OperationalRequestEntry {
  id: string
  request_type: OperationalRequestType
  title: string
  requesting_state: string
  requesting_state_id?: string | null
  requesting_district: string
  target_state: string
  target_district?: string | null
  location_label: string
  quantity: number
  unit: string
  reason: string
  urgency_level: 'CRITICAL' | 'HIGH' | 'MODERATE' | string
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'MORE_INFO_REQUIRED' | string
  requested_by: string
  requested_by_role: string
  reviewed_by: string | null
  review_note: string | null
  reviewed_at: string | null
  requester_notified: boolean
  created_at: string
}

export interface VerifiedRoadRecord {
  key: string
  state: string
  district: string
  road_name: string
  status: 'OPEN' | 'HIGH_RISK' | 'FLOODED' | 'CLOSED' | string
  reason: string
  verified_by: string
  verified_at: string
  source_category: string
}

export interface ApprovalsSummary {
  pending_field_reports: number
  pending_interstate_requests: number
  pending_operational_requests: number
  pending_user_requests: number
  total_pending: number
}

export function loadStoredToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function saveStoredToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token)
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // Ignore storage errors in private browsing
  }
}

async function authFetch<T>(path: string, token: string | null, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) ?? {}),
  }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers })
  if (!res.ok) {
    let msg = `Request failed (${res.status})`
    try {
      const err = (await res.json()) as { detail?: string }
      if (err.detail) msg = err.detail
    } catch {
      // Keep default
    }
    throw new Error(msg)
  }
  return (await res.json()) as T
}

export async function fetchDemoAccounts(): Promise<{
  demo_only_notice: string
  accounts: DemoAccountMeta[]
}> {
  return authFetch('/api/auth/demo-accounts', null)
}

export async function loginApi(
  usernameOrEmail: string,
  password: string,
): Promise<{ access_token: string; expires_at: number; user: AuthUser }> {
  return authFetch('/api/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({ username: usernameOrEmail.trim(), password }),
  })
}

export async function logoutApi(token: string): Promise<void> {
  await authFetch('/api/auth/logout', token, { method: 'POST' })
}

export async function fetchMeApi(token: string): Promise<{ user: AuthUser }> {
  return authFetch('/api/auth/me', token)
}

export async function fetchScopedSync(
  token: string,
  scenarioId: string,
): Promise<{
  sync_version: number
  scenario_name: string
  scoped_role: UserRole
  scoped_jurisdiction: string
  summary: {
    affected_states_count: number
    affected_districts_count: number
    affected_villages_count: number
    estimated_population_at_risk: number
    estimated_evacuees: number
    shelter_count: number
    total_shelter_capacity: number
    assigned_evacuees: number
    unassigned_evacuees: number
    capacity_shortage: number
    food_required: number
    water_required: number
    medical_required: number
  }
  villages: { id: string; name: string; state: string; district: string; estimated_evac_requirement: number; cyclone_exposure_level: string }[]
  shelters: { id: string; name: string; state: string; district: string; capacity: number; assigned_occupancy: number; remaining_capacity: number }[]
}> {
  return authFetch(`/api/rbac/sync?scenario_id=${encodeURIComponent(scenarioId)}`, token)
}

export async function fetchUsersApi(token: string): Promise<{ users: AuthUser[] }> {
  return authFetch('/api/rbac/users', token)
}

export async function createUserApi(
  token: string,
  payload: {
    email: string
    name: string
    password: string
    role: UserRole
    state: string | null
    district: string | null
  },
): Promise<{ user: AuthUser }> {
  return authFetch('/api/rbac/users', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function fetchAuditLogsApi(token: string): Promise<{ logs: AuditLogEntry[] }> {
  return authFetch('/api/rbac/audit-logs?limit=30', token)
}

export async function fetchFieldReportsApi(token: string): Promise<{ reports: FieldReportEntry[] }> {
  return authFetch('/api/field/reports', token)
}

export async function submitFieldReportApi(
  token: string,
  payload: {
    report_type?: FieldReportType
    shelter_id?: string | null
    shelter_name: string
    shelter_status?: 'operational' | 'closed' | 'unavailable' | 'unverified'
    verified_occupancy?: number
    food_stock_meals?: number
    water_stock_liters?: number
    road_name?: string
    road_status?: 'OPEN' | 'HIGH_RISK' | 'FLOODED' | 'CLOSED'
    food_distributed_meals?: number
    water_distributed_liters?: number
    medical_distributed_kits?: number
    condition_note: string
  },
): Promise<{ report: FieldReportEntry }> {
  return authFetch('/api/field/reports', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function reviewFieldReportApi(
  token: string,
  reportId: string,
  decision: 'approved' | 'rejected' | 'more_info_required',
  reviewNote?: string,
  scenarioId?: string,
): Promise<{ report: FieldReportEntry; synced_to_plan?: boolean }> {
  return authFetch(`/api/field/reports/${encodeURIComponent(reportId)}/review`, token, {
    method: 'POST',
    body: JSON.stringify({
      decision,
      review_note: reviewNote ?? '',
      scenario_id: scenarioId,
    }),
  })
}

export async function fetchOperationalRequestsApi(
  token: string,
): Promise<{ requests: OperationalRequestEntry[] }> {
  return authFetch('/api/rbac/operational-requests', token)
}

export async function createOperationalRequestApi(
  token: string,
  payload: {
    request_type: OperationalRequestType
    title: string
    location_label: string
    quantity: number
    unit: string
    reason: string
    urgency_level: 'CRITICAL' | 'HIGH' | 'MODERATE'
    target_state?: string
    target_district?: string
  },
): Promise<{ request: OperationalRequestEntry }> {
  return authFetch('/api/rbac/operational-requests', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function reviewOperationalRequestApi(
  token: string,
  requestId: string,
  decision: 'APPROVED' | 'REJECTED' | 'MORE_INFO_REQUIRED',
  reviewNote: string,
): Promise<{ request: OperationalRequestEntry }> {
  return authFetch(`/api/rbac/operational-requests/${encodeURIComponent(requestId)}/review`, token, {
    method: 'POST',
    body: JSON.stringify({ decision, review_note: reviewNote }),
  })
}

export async function fetchVerifiedRoadsApi(
  token: string,
): Promise<{ roads: VerifiedRoadRecord[] }> {
  return authFetch('/api/rbac/roads/verified-status', token)
}

export async function fetchApprovalsSummaryApi(
  token: string,
): Promise<ApprovalsSummary> {
  return authFetch('/api/rbac/approvals/summary', token)
}

export interface SyncPulsePayload {
  event_version: number
  last_event_at: string
  last_event_note: string
  sync_version: number
  last_updated: string | null
  pending_summary: ApprovalsSummary
  verified_roads_count: number
}

export async function fetchSyncPulseApi(
  token: string,
): Promise<SyncPulsePayload> {
  return authFetch('/api/rbac/sync/pulse', token)
}

export interface ScopedDistrictItem {
  id: string
  district: string
  state: string
  state_id?: string
  is_coastal?: boolean
}

export async function fetchScopedDistrictsApi(
  token: string,
  state?: string,
): Promise<{ scoped_role: string; state: string | null; count: number; districts: ScopedDistrictItem[] }> {
  const qs = state ? `?state=${encodeURIComponent(state)}` : ''
  return authFetch(`/api/rbac/districts${qs}`, token)
}

export interface NationalSummaryStateRow {
  state: string
  state_id: string
  is_ut: boolean
  district_count: number
  settlement_count: number
  shelter_count: number
  road_count: number
  estimated_population: number
  evacuation_demand: number
  total_shelter_capacity: number
  occupied_beds: number
  available_beds: number
  safe_routes: number
  high_risk_routes: number
  closed_routes: number
}

export interface NationalSummaryPayload {
  role_label: string
  states_count: number
  union_territories_count: number
  total_entities: number
  verified_boundary_districts: number
  lgd_reference_districts: number
  district_count_difference_note: string
  authority_accounts_count: number
  settlements_count: number
  shelters_count: number
  roads_count: number
  route_counts: Record<string, number>
  totals: {
    estimated_population: number
    evacuation_demand: number
    total_shelter_capacity: number
    occupied_beds: number
    available_beds: number
    food_shortage_meals: number
    water_shortage_liters: number
  }
  by_state: NationalSummaryStateRow[]
  data_label: string
}

export async function fetchNationalSummaryApi(token: string): Promise<NationalSummaryPayload> {
  return authFetch('/api/rbac/national/summary', token)
}

export interface NationalMapOverviewPayload {
  data_label: string
  states_count: number
  ut_count: number
  verified_boundary_districts: number
  shelters_count: number
  routes_count: number
  // [id, name, state, district, lat, lng, total_beds, occupied_beds, available_beds, status_color]
  shelters: [string, string, string, string, number, number, number, number, number, string][]
  // [from_lat, from_lng, to_lat, to_lng, status, name, state, district, dist_km, travel_min, village_name, shelter_name]
  routes: [number, number, number, number, string, string, string, string, number, number, string, string][]
}

export async function fetchNationalMapOverviewApi(token: string): Promise<NationalMapOverviewPayload> {
  return authFetch('/api/rbac/national/map-overview', token)
}

export interface NationalSettlementItem {
  id: string
  name: string
  state: string
  state_id: string
  district: string
  district_id: string
  lat: number
  lng: number
  is_coastal: boolean
  estimated_population: number
  vulnerable_population: number
  risk_level: string
  flood_risk: string
  evacuation_demand: number
  source_category: string
  last_updated: string
}

export interface NationalShelterItem {
  id: string
  name: string
  state: string
  state_id: string
  district: string
  district_id: string
  lat: number
  lng: number
  total_beds: number
  occupied_beds: number
  available_beds: number
  occupancy_pct: number
  bed_status_color: string
  operational_status: string
  food_stock_meals: number
  food_required_meals: number
  water_stock_liters: number
  water_required_liters: number
  medical_kits: number
  source_category: string
  last_updated: string
}

export async function fetchNationalCollectionApi<T>(
  token: string,
  kind: 'settlements' | 'shelters' | 'roads',
  params?: { state?: string; district?: string; status?: string; limit?: number; offset?: number },
): Promise<{ kind: string; total: number; limit: number; offset: number; data_label: string; items: T[] }> {
  const qs = new URLSearchParams()
  if (params?.state && params.state !== 'ALL') qs.set('state', params.state)
  if (params?.district && params.district !== 'ALL') qs.set('district', params.district)
  if (params?.status && params.status !== 'ALL') qs.set('status', params.status)
  if (params?.limit) qs.set('limit', String(params.limit))
  if (params?.offset !== undefined) qs.set('offset', String(params.offset))
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return authFetch(`/api/rbac/national/${kind}${suffix}`, token)
}

export interface PendingAccountRecord {
  id: string
  full_name: string
  email: string
  username: string
  state: string
  district: string
  designation: string
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | string
  assigned_role: string | null
  created_at: string
}

export async function fetchAuthStatus(): Promise<{
  ceo_configured: boolean
  missing_env_vars: string[]
}> {
  return authFetch('/api/auth/status', null)
}

export async function registerAccountApi(payload: {
  full_name: string
  email: string
  username: string
  password: string
  confirm_password: string
  state: string
  district: string
  designation: string
}): Promise<{ status: string; message: string; account: PendingAccountRecord }> {
  return authFetch('/api/auth/register', null, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function fetchPendingAccountsApi(
  token: string,
): Promise<{ accounts: PendingAccountRecord[] }> {
  return authFetch('/api/rbac/pending-accounts', token)
}

export async function reviewPendingAccountApi(
  token: string,
  accountId: string,
  payload: {
    decision: 'approve' | 'reject'
    role?: 'STATE_AUTHORITY' | 'DISTRICT_AUTHORITY' | 'FIELD_OFFICER'
    state?: string
    district?: string
  },
): Promise<{ result: PendingAccountRecord }> {
  return authFetch(`/api/rbac/pending-accounts/${encodeURIComponent(accountId)}/review`, token, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
