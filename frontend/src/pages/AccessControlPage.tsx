import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  ClipboardCheck,
  Construction,
  HelpCircle,
  KeyRound,
  Lock,
  LogOut,
  PackageMinus,
  Shield,
  ShieldAlert,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { PageHeader, StatCard } from '@/components/ui/stat-card'
import {
  createOperationalRequestApi,
  createUserApi,
  fetchApprovalsSummaryApi,
  fetchAuditLogsApi,
  fetchDemoAccounts,
  fetchFieldReportsApi,
  fetchNationalSummaryApi,
  fetchOperationalRequestsApi,
  fetchPendingAccountsApi,
  fetchScopedDistrictsApi,
  fetchScopedSync,
  fetchUsersApi,
  fetchVerifiedRoadsApi,
  loginApi,
  reviewFieldReportApi,
  reviewOperationalRequestApi,
  reviewPendingAccountApi,
  submitFieldReportApi,
  type ApprovalsSummary,
  type AuditLogEntry,
  type AuthUser,
  type DemoAccountMeta,
  type FieldReportEntry,
  type FieldReportType,
  type NationalSummaryPayload,
  type OperationalRequestEntry,
  type OperationalRequestType,
  type PendingAccountRecord,
  type ScopedDistrictItem,
  type UserRole,
  type VerifiedRoadRecord,
} from '@/lib/auth'
import { formatNumber } from '@/lib/utils'

interface AccessControlPageProps {
  token: string | null
  user: AuthUser | null
  activeScenarioId: string
  syncSignal?: number
  onDataMutated?: () => void
  onSignedIn: (token: string, user: AuthUser) => void
  onSignOut: () => void
}

const MONITORED_STATES = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
]

const ROLE_BADGE: Record<UserRole, 'destructive' | 'warning' | 'default' | 'secondary'> = {
  SUPER_ADMIN: 'destructive',
  STATE_AUTHORITY: 'warning',
  DISTRICT_AUTHORITY: 'default',
  FIELD_OFFICER: 'secondary',
}

export function AccessControlPage({
  token,
  user,
  activeScenarioId,
  syncSignal = 0,
  onDataMutated,
  onSignedIn,
  onSignOut,
}: AccessControlPageProps) {
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountMeta[]>([])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [loggingIn, setLoggingIn] = useState(false)

  const [scopedData, setScopedData] = useState<Awaited<ReturnType<typeof fetchScopedSync>> | null>(null)
  const [natSummary, setNatSummary] = useState<NationalSummaryPayload | null>(null)
  const [users, setUsers] = useState<AuthUser[]>([])
  const [pendingAccounts, setPendingAccounts] = useState<PendingAccountRecord[]>([])
  const [assignRoleMap, setAssignRoleMap] = useState<Record<string, 'STATE_AUTHORITY' | 'DISTRICT_AUTHORITY' | 'FIELD_OFFICER'>>({})
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([])
  const [reports, setReports] = useState<FieldReportEntry[]>([])
  const [opRequests, setOpRequests] = useState<OperationalRequestEntry[]>([])
  const [verifiedRoads, setVerifiedRoads] = useState<VerifiedRoadRecord[]>([])
  const [scopedDistricts, setScopedDistricts] = useState<ScopedDistrictItem[]>([])
  const [approvalsSummary, setApprovalsSummary] = useState<ApprovalsSummary | null>(null)
  const [reviewNoteMap, setReviewNoteMap] = useState<Record<string, string>>({})
  const [actionMsg, setActionMsg] = useState<string | null>(null)
  const [actionErr, setActionErr] = useState<string | null>(null)

  // Field report form (Shelter Update | Road Status / Closure | Relief Distribution)
  const [reportType, setReportType] = useState<FieldReportType>('shelter_update')
  const [shName, setShName] = useState('')
  const [shStatus, setShStatus] = useState<'operational' | 'closed' | 'unavailable' | 'unverified'>('operational')
  const [occ, setOcc] = useState('320')
  const [food, setFood] = useState('4500')
  const [water, setWater] = useState('5200')
  const [roadName, setRoadName] = useState('')
  const [roadStatus, setRoadStatus] = useState<'OPEN' | 'HIGH_RISK' | 'FLOODED' | 'CLOSED'>('CLOSED')
  const [distFood, setDistFood] = useState('250')
  const [distWater, setDistWater] = useState('300')
  const [distMed, setDistMed] = useState('15')
  const [note, setNote] = useState('Power stable; water tanker scheduled.')

  // Operational Request form (District / State -> CEO / State approval)
  const [opType, setOpType] = useState<OperationalRequestType>('CAPACITY_EXPANSION')
  const [opTitle, setOpTitle] = useState('')
  const [opLoc, setOpLoc] = useState('')
  const [opQty, setOpQty] = useState('500')
  const [opUnit, setOpUnit] = useState('beds')
  const [opUrgency, setOpUrgency] = useState<'CRITICAL' | 'HIGH' | 'MODERATE'>('HIGH')
  const [opReason, setOpReason] = useState('')
  const [opTargetState, setOpTargetState] = useState(user?.state ?? 'Andhra Pradesh')

  // Create user form (CEO creates directly; State Authority sends access request to Admin/CEO!)
  const [nuEmail, setNuEmail] = useState('')
  const [nuName, setNuName] = useState('')
  const [nuPassword, setNuPassword] = useState('')
  const [nuRole, setNuRole] = useState<UserRole>(
    user?.role === 'STATE_AUTHORITY' ? 'FIELD_OFFICER' : 'STATE_AUTHORITY',
  )
  const [nuState, setNuState] = useState(user?.state ?? 'Andhra Pradesh')
  const [nuDistrict, setNuDistrict] = useState(user?.district ?? '')

  useEffect(() => {
    void fetchDemoAccounts()
      .then((res) => setDemoAccounts(res.accounts))
      .catch(() => {})
  }, [])

  const loadProtectedData = useCallback(async () => {
    if (!token || !user) return
    try {
      const [sc, rep, aud, ops, roads, appr, distRes] = await Promise.all([
        fetchScopedSync(token, activeScenarioId),
        fetchFieldReportsApi(token),
        fetchAuditLogsApi(token),
        fetchOperationalRequestsApi(token),
        fetchVerifiedRoadsApi(token),
        fetchApprovalsSummaryApi(token),
        fetchScopedDistrictsApi(token),
      ])
      setScopedData(sc)
      setScopedDistricts(distRes.districts)
      if (distRes.districts.length > 0) {
        setNuDistrict((prev) =>
          distRes.districts.some((d) => d.district.toLowerCase() === prev.toLowerCase())
            ? prev
            : distRes.districts[0].district,
        )
      }
      if (sc.shelters?.length) {
        const firstShelter = sc.shelters[0].name
        setShName((prev) => prev || firstShelter)
        setOpLoc((prev) => prev || firstShelter)
      }
      setReports(rep.reports)
      setAuditLogs(aud.logs)
      setOpRequests(ops.requests)
      setVerifiedRoads(roads.roads)
      setApprovalsSummary(appr)

      if (user.role === 'SUPER_ADMIN') {
        const [ures, pres, ns] = await Promise.all([
          fetchUsersApi(token),
          fetchPendingAccountsApi(token),
          fetchNationalSummaryApi(token),
        ])
        setUsers(ures.users)
        setPendingAccounts(pres.accounts)
        setNatSummary(ns)
      } else if (user.role === 'STATE_AUTHORITY') {
        const [ures, pres] = await Promise.all([
          fetchUsersApi(token),
          fetchPendingAccountsApi(token),
        ])
        setUsers(ures.users)
        setPendingAccounts(pres.accounts)
        setNatSummary(null)
      } else {
        setUsers([])
        setPendingAccounts([])
        setNatSummary(null)
      }
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to load authorized data')
    }
  }, [token, user, activeScenarioId])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadProtectedData()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [loadProtectedData, syncSignal])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoggingIn(true)
    setAuthError(null)
    try {
      const res = await loginApi(email, password)
      onSignedIn(res.access_token, res.user)
      setPassword('')
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setLoggingIn(false)
    }
  }

  const handleSubmitField = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return
    setActionErr(null)
    try {
      await submitFieldReportApi(token, {
        report_type: reportType,
        shelter_name: reportType === 'road_status' ? (roadName.trim() || shName || 'Corridor') : shName,
        shelter_status: shStatus,
        verified_occupancy: reportType === 'shelter_update' ? Number(occ) || 0 : 0,
        food_stock_meals: reportType === 'shelter_update' ? Number(food) || 0 : 0,
        water_stock_liters: reportType === 'shelter_update' ? Number(water) || 0 : 0,
        road_name: reportType === 'road_status' ? roadName.trim() : undefined,
        road_status: reportType === 'road_status' ? roadStatus : undefined,
        food_distributed_meals: reportType === 'relief_distribution' ? Number(distFood) || 0 : 0,
        water_distributed_liters: reportType === 'relief_distribution' ? Number(distWater) || 0 : 0,
        medical_distributed_kits: reportType === 'relief_distribution' ? Number(distMed) || 0 : 0,
        condition_note: note,
      })
      setActionMsg(
        reportType === 'road_status'
          ? `Road status report (${roadStatus}) queued for verification — unverified reports do not override official routing until approved.`
          : reportType === 'relief_distribution'
            ? 'Relief distribution report queued. Stock will deduct automatically once verified.'
            : 'Shelter verification report submitted for District / State Authority review.',
      )
      await loadProtectedData()
      onDataMutated?.()
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Submit failed')
    }
  }

  const handleReview = async (
    reportId: string,
    decision: 'approved' | 'rejected' | 'more_info_required',
  ) => {
    if (!token) return
    setActionErr(null)
    try {
      const rNote = reviewNoteMap[reportId] ?? ''
      const res = await reviewFieldReportApi(token, reportId, decision, rNote, activeScenarioId)
      setActionMsg(
        decision === 'approved'
          ? `Field report verified & approved${res.synced_to_plan ? ' — live plan & stock updated!' : ' (routing/status synced).'}`
          : `Field report marked ${decision.replace(/_/g, ' ')}.`,
      )
      setReviewNoteMap((prev) => ({ ...prev, [reportId]: '' }))
      await loadProtectedData()
      onDataMutated?.()
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Review failed')
    }
  }

  const handleCreateOpRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return
    setActionErr(null)
    try {
      await createOperationalRequestApi(token, {
        request_type: opType,
        title: opTitle.trim(),
        location_label: opLoc.trim(),
        quantity: Number(opQty) || 0,
        unit: opUnit.trim() || 'units',
        reason: opReason.trim(),
        urgency_level: opUrgency,
        target_state: opTargetState,
      })
      setOpTitle('')
      setOpReason('')
      setActionMsg('Operational request submitted to State Authority / ADMIN approval queue.')
      await loadProtectedData()
      onDataMutated?.()
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Request submission failed')
    }
  }

  const handleReviewOpRequest = async (
    reqId: string,
    decision: 'APPROVED' | 'REJECTED' | 'MORE_INFO_REQUIRED',
  ) => {
    if (!token) return
    setActionErr(null)
    try {
      await reviewOperationalRequestApi(token, reqId, decision, reviewNoteMap[reqId] ?? '')
      setReviewNoteMap((prev) => ({ ...prev, [reqId]: '' }))
      setActionMsg(`Request ${decision.replace(/_/g, ' ')} — requester notified and audit log updated.`)
      await loadProtectedData()
      onDataMutated?.()
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Review failed')
    }
  }

  const handleReviewPending = async (accountId: string, decision: 'approve' | 'reject') => {
    if (!token) return
    setActionErr(null)
    try {
      const role = assignRoleMap[accountId] ?? 'FIELD_OFFICER'
      await reviewPendingAccountApi(token, accountId, {
        decision,
        role: decision === 'approve' ? role : undefined,
      })
      setActionMsg(`Registration ${decision === 'approve' ? 'approved & role assigned' : 'rejected'} (audit logged).`)
      await loadProtectedData()
      onDataMutated?.()
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to review registration')
    }
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return
    setActionErr(null)
    try {
      const targetState = user?.role === 'STATE_AUTHORITY' ? user.state : nuRole === 'SUPER_ADMIN' ? null : nuState
      const res = await createUserApi(token, {
        email: nuEmail,
        name: nuName,
        password: nuPassword,
        role: nuRole,
        state: targetState,
        district: nuRole === 'DISTRICT_AUTHORITY' || nuRole === 'FIELD_OFFICER' ? nuDistrict : null,
      })
      setNuEmail('')
      setNuName('')
      setNuPassword('')
      const pendingFlag = (res as { pending_admin_approval?: boolean }).pending_admin_approval
      setActionMsg(
        pendingFlag
          ? 'Access request sent to ADMIN for approval. The user account will be created only after ADMIN approves it.'
          : 'User account created (audit logged).',
      )
      await loadProtectedData()
      onDataMutated?.()
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Request failed')
    }
  }

  if (!user || !token) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Role-Based Government Access Control"
          description="Sign in with a hierarchical account (Super Admin, State Authority, District Authority, or Field / Relief Officer). Server-enforced scrypt auth & jurisdiction filtering."
          badge={<Badge variant="warning">DEMO RBAC</Badge>}
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-5 border-sky-500/30">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-sky-400" />
                Sign In to CycloneGuard
              </CardTitle>
              <CardDescription>
                Passwords are verified server-side using salted <code>scrypt</code> hashes and HMAC-signed session tokens.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleLogin} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-300">Email</label>
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="role@cycloneguard.demo"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-300">Password</label>
                  <Input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password (non-prod demo: Demo@2026!)"
                  />
                </div>
                {authError && (
                  <div className="rounded-lg border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-200">
                    {authError}
                  </div>
                )}
                <Button type="submit" className="w-full" disabled={loggingIn}>
                  <KeyRound className="h-3.5 w-3.5" />
                  {loggingIn ? 'Authenticating...' : 'Sign In'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle>Demonstration Accounts (Click Email to Pre-fill)</CardTitle>
              <CardDescription>
                Clearly labelled non-production demo accounts covering all 4 roles. Automatic calculations remain active for every role.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => setEmail(acc.email)}
                  className={`w-full cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors flex items-center justify-between gap-2 ${
                    email === acc.email
                      ? 'border-sky-500 bg-sky-500/15'
                      : 'border-slate-800 bg-slate-950/60 hover:bg-slate-900'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">{acc.name}</div>
                    <div className="text-[10px] font-mono text-slate-400 truncate">
                      {acc.email} · {acc.jurisdiction_label}
                    </div>
                  </div>
                  <Badge variant={ROLE_BADGE[acc.role]} className="shrink-0 text-[9px]">
                    {acc.role}
                  </Badge>
                </button>
              ))}
              <div className="pt-2 text-[10px] text-amber-300">
                Non-production local demo password: <code className="font-mono font-bold">Demo@2026!</code> (override via <code>DEMO_USER_PASSWORD</code> in <code>backend/.env</code>).
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Role Dashboard — ${user.name}`}
        description={`Jurisdiction: ${user.jurisdiction_label} · Automatic risk, shelter & relief calculations stay live and strictly filtered server-side.`}
        badge={<Badge variant={ROLE_BADGE[user.role]}>{user.role === 'SUPER_ADMIN' ? 'ADMIN' : user.role}</Badge>}
        actions={
          <Button variant="outline" size="sm" onClick={onSignOut}>
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </Button>
        }
      />

      {actionMsg && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          {actionMsg}
        </div>
      )}
      {actionErr && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-200">
          {actionErr}
        </div>
      )}

      {/* Jurisdiction-Scoped / All-India ADMIN Automatic KPIs */}
      {user.role === 'SUPER_ADMIN' && natSummary ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard
            label="Districts (All India)"
            value={formatNumber(natSummary.verified_boundary_districts)}
            sub={`${natSummary.states_count} States & ${natSummary.union_territories_count} UTs (LGD ref ${natSummary.lgd_reference_districts})`}
            icon={<Shield className="h-4 w-4" />}
            accent="cyan"
          />
          <StatCard
            label="Settlements (All India)"
            value={formatNumber(natSummary.settlements_count)}
            sub={`Pop. ${formatNumber(natSummary.totals.estimated_population)}`}
            icon={<Users className="h-4 w-4" />}
            accent="amber"
          />
          <StatCard
            label="Occupied / Evac Demand"
            value={formatNumber(natSummary.totals.occupied_beds)}
            sub={`of ${formatNumber(natSummary.totals.evacuation_demand)} (${formatNumber(natSummary.totals.available_beds)} beds free)`}
            icon={<ShieldAlert className="h-4 w-4" />}
            accent="emerald"
          />
          <StatCard
            label="Food Shortage (All)"
            value={formatNumber(natSummary.totals.food_shortage_meals)}
            sub={`Meals across ${formatNumber(natSummary.shelters_count)} shelters`}
            icon={<ClipboardCheck className="h-4 w-4" />}
            accent="cyan"
          />
          <div className="col-span-2 lg:col-span-1">
            <StatCard
              label="Water Shortage (All)"
              value={`${formatNumber(natSummary.totals.water_shortage_liters)} L`}
              sub={`${formatNumber(natSummary.roads_count)} road segments`}
              icon={<ClipboardCheck className="h-4 w-4" />}
              accent="violet"
            />
          </div>
        </div>
      ) : scopedData ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard
            label="Scoped Districts"
            value={scopedData.summary.affected_districts_count}
            sub={scopedData.scoped_jurisdiction}
            icon={<Shield className="h-4 w-4" />}
            accent="cyan"
          />
          <StatCard
            label="Villages in Scope"
            value={scopedData.summary.affected_villages_count}
            sub={`Pop. ${formatNumber(scopedData.summary.estimated_population_at_risk)}`}
            icon={<Users className="h-4 w-4" />}
            accent="amber"
          />
          <StatCard
            label="Assigned / Evacuees"
            value={`${formatNumber(scopedData.summary.assigned_evacuees)}`}
            sub={`of ${formatNumber(scopedData.summary.estimated_evacuees)}`}
            icon={<ShieldAlert className="h-4 w-4" />}
            accent="emerald"
          />
          <StatCard
            label="Food Required"
            value={formatNumber(scopedData.summary.food_required)}
            sub="Meal portions (auto)"
            icon={<ClipboardCheck className="h-4 w-4" />}
            accent="cyan"
          />
          <div className="col-span-2 lg:col-span-1">
            <StatCard
              label="Water Required"
              value={`${formatNumber(scopedData.summary.water_required)} L`}
              sub="Drinking water (auto)"
              icon={<ClipboardCheck className="h-4 w-4" />}
              accent="violet"
            />
          </div>
        </div>
      ) : null}

      {/* Unified Pending Approvals Summary Strip */}
      {approvalsSummary && (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/15 px-3.5 py-2.5 flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-amber-300/80">Pending Field Reports</div>
              <div className="font-mono text-lg font-bold text-white">{approvalsSummary.pending_field_reports}</div>
            </div>
            <ClipboardCheck className="h-4 w-4 text-amber-400" />
          </div>
          <div className="rounded-xl border border-sky-500/35 bg-sky-950/15 px-3.5 py-2.5 flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-sky-300/80">Operational Requests</div>
              <div className="font-mono text-lg font-bold text-white">{approvalsSummary.pending_operational_requests}</div>
            </div>
            <ShieldAlert className="h-4 w-4 text-sky-400" />
          </div>
          <div className="rounded-xl border border-violet-500/35 bg-violet-950/15 px-3.5 py-2.5 flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-violet-300/80">Inter-State Requests</div>
              <div className="font-mono text-lg font-bold text-white">{approvalsSummary.pending_interstate_requests}</div>
            </div>
            <Shield className="h-4 w-4 text-violet-400" />
          </div>
          <div className="rounded-xl border border-red-500/35 bg-red-950/15 px-3.5 py-2.5 flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-red-300/80">Verified Roads Tracked</div>
              <div className="font-mono text-lg font-bold text-white">{verifiedRoads.length}</div>
            </div>
            <Construction className="h-4 w-4 text-red-400" />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Field / Relief Officer Submission Form (3 tabs) */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Field Officer Operations — Submit Verified Report</CardTitle>
            <CardDescription>
              Unverified field reports never override official live data until reviewed &amp; approved by District / State / ADMIN.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'shelter_update', label: 'Shelter / Occupancy', icon: ClipboardCheck },
                { id: 'road_status', label: 'Road Closure / Reopen', icon: Construction },
                { id: 'relief_distribution', label: 'Relief Distribution', icon: PackageMinus },
              ] as const).map((tab) => {
                const Icon = tab.icon
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setReportType(tab.id)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      reportType === tab.id
                        ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                        : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-3 w-3" /> {tab.label}
                  </button>
                )
              })}
            </div>

            <form onSubmit={handleSubmitField} className="grid grid-cols-2 gap-2.5 text-xs">
              {reportType === 'shelter_update' && (
                <>
                  <div className="col-span-2 space-y-1">
                    <label className="text-[10px] text-slate-400">Assigned Shelter / Location</label>
                    <Input value={shName} onChange={(e) => setShName(e.target.value)} required />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400">Operational Status</label>
                    <select
                      value={shStatus}
                      onChange={(e) => setShStatus(e.target.value as 'operational' | 'closed' | 'unavailable' | 'unverified')}
                      className="h-8 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                    >
                      <option value="operational">Operational</option>
                      <option value="closed">Closed</option>
                      <option value="unavailable">Unavailable</option>
                      <option value="unverified">Unverified</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400">Verified Occupancy (persons)</label>
                    <Input type="number" min={0} value={occ} onChange={(e) => setOcc(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400">Food Stock (meals)</label>
                    <Input type="number" min={0} value={food} onChange={(e) => setFood(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400">Water Stock (L)</label>
                    <Input type="number" min={0} value={water} onChange={(e) => setWater(e.target.value)} />
                  </div>
                </>
              )}

              {reportType === 'road_status' && (
                <>
                  <div className="col-span-2 space-y-1">
                    <label className="text-[10px] text-slate-400">Road / Corridor Name</label>
                    <Input
                      placeholder="e.g., NH-66 Coastal Bridge / SH-32 Link"
                      value={roadName}
                      onChange={(e) => setRoadName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="col-span-2 space-y-1">
                    <label className="text-[10px] text-slate-400">Reported Road Condition</label>
                    <select
                      value={roadStatus}
                      onChange={(e) => setRoadStatus(e.target.value as 'OPEN' | 'HIGH_RISK' | 'FLOODED' | 'CLOSED')}
                      className="h-8 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                    >
                      <option value="CLOSED">CLOSED / BLOCKED (remove from recommended routes)</option>
                      <option value="FLOODED">FLOODED (flag high hazard)</option>
                      <option value="HIGH_RISK">HIGH RISK (caution)</option>
                      <option value="OPEN">REOPENED / OPEN (clear blockage)</option>
                    </select>
                  </div>
                </>
              )}

              {reportType === 'relief_distribution' && (
                <>
                  <div className="col-span-2 space-y-1">
                    <label className="text-[10px] text-slate-400">Shelter / Distribution Point</label>
                    <Input value={shName} onChange={(e) => setShName(e.target.value)} required />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400">Meals Distributed</label>
                    <Input type="number" min={0} value={distFood} onChange={(e) => setDistFood(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-slate-400">Water Distributed (L)</label>
                    <Input type="number" min={0} value={distWater} onChange={(e) => setDistWater(e.target.value)} />
                  </div>
                  <div className="col-span-2 space-y-1">
                    <label className="text-[10px] text-slate-400">Medical Kits Distributed</label>
                    <Input type="number" min={0} value={distMed} onChange={(e) => setDistMed(e.target.value)} />
                  </div>
                </>
              )}

              <div className="col-span-2 space-y-1">
                <label className="text-[10px] text-slate-400">Condition / Reason Note</label>
                <Input value={note} onChange={(e) => setNote(e.target.value)} required />
              </div>
              <div className="col-span-2">
                <Button type="submit" size="sm" className="w-full">
                  Submit {reportType.replace(/_/g, ' ')} for Verification
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Field Report Review Queue */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              Field Update &amp; Verification Queue ({reports.length})
              {approvalsSummary && approvalsSummary.pending_field_reports > 0 && (
                <Badge variant="warning" className="ml-2 text-[10px]">
                  {approvalsSummary.pending_field_reports} pending
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              {user.role === 'FIELD_OFFICER'
                ? 'Showing your submissions (approval requires District/State/ADMIN).'
                : `Scoped to ${user.jurisdiction_label}. Approved updates sync live to shelters, relief stock & routing.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 max-h-[340px] overflow-y-auto">
            {reports.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">No field reports submitted yet.</p>
            ) : (
              reports.map((r) => (
                <div key={r.id} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {r.location_label || r.shelter_name}{' '}
                      <span className="text-[10px] font-normal text-sky-300">
                        [{(r.report_type ?? 'shelter_update').replace(/_/g, ' ')}]
                      </span>
                    </span>
                    <Badge variant={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'destructive' : 'warning'}>
                      {r.verification_status ?? r.status}
                    </Badge>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {r.district}, {r.state} · by {r.submitted_by} · {new Date(r.created_at).toLocaleTimeString()}
                  </div>
                  {r.report_type === 'road_status' ? (
                    <div className="text-[11px] font-mono text-amber-200">
                      Road status: <strong>{r.road_status}</strong>
                    </div>
                  ) : r.report_type === 'relief_distribution' ? (
                    <div className="text-[11px] text-cyan-200">
                      Distributed: {r.food_distributed_meals ?? 0} meals · {r.water_distributed_liters ?? 0} L · {r.medical_distributed_kits ?? 0} med kits
                    </div>
                  ) : (
                    <div className="text-[10px] text-slate-300">
                      Status: {r.shelter_status ?? 'operational'} · Occ {r.verified_occupancy} · Food {r.food_stock_meals} · Water {r.water_stock_liters}L
                    </div>
                  )}
                  {r.condition_note && <div className="text-[11px] text-slate-300">{r.condition_note}</div>}
                  {r.review_note && (
                    <div className="text-[10px] text-amber-300">Reviewer note: {r.review_note}</div>
                  )}
                  {r.status === 'pending_review' && user.role !== 'FIELD_OFFICER' && (
                    <div className="space-y-1.5 pt-1">
                      <Input
                        placeholder="Optional verification / rejection reason..."
                        value={reviewNoteMap[r.id] ?? ''}
                        onChange={(e) => setReviewNoteMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                        className="h-7 text-[11px]"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => void handleReview(r.id, 'approved')}>
                          <CheckCircle2 className="h-3 w-3 text-emerald-400" /> Approve &amp; Sync
                        </Button>
                        <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => void handleReview(r.id, 'more_info_required')}>
                          <HelpCircle className="h-3 w-3 text-amber-400" /> More Info
                        </Button>
                        <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => void handleReview(r.id, 'rejected')}>
                          <XCircle className="h-3 w-3 text-red-400" /> Reject
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Live Verified Road Status Registry (Synced to Routing Engine!) */}
      {verifiedRoads.length > 0 && (
        <Card className="border-red-500/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Construction className="h-4 w-4 text-red-400" />
              Verified Road Status Registry ({verifiedRoads.length})
            </CardTitle>
            <CardDescription>
              CLOSED and FLOODED corridors here are automatically excluded/penalized by the OSRM routing engine.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {verifiedRoads.map((rd) => (
              <div key={rd.key} className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{rd.road_name}</div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {rd.district}, {rd.state} · {rd.reason} · Verified by {rd.verified_by}
                  </div>
                </div>
                <Badge
                  variant={
                    rd.status === 'CLOSED'
                      ? 'destructive'
                      : rd.status === 'OPEN'
                        ? 'success'
                        : 'warning'
                  }
                >
                  {rd.status}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Unified Authority Requests & CEO Approval Workflow */}
      {user.role !== 'FIELD_OFFICER' && (
        <Card className="border-sky-500/35">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex flex-wrap items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-sky-400" />
              Operational &amp; ADMIN Approval Requests ({opRequests.length})
              {approvalsSummary && approvalsSummary.pending_operational_requests > 0 && (
                <Badge variant="warning" className="text-[10px]">
                  {approvalsSummary.pending_operational_requests} pending
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Request additional shelter capacity, cross-district relief support, emergency resources, or official road-closure alerts. Decisions persist with full audit trail.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={handleCreateOpRequest} className="grid grid-cols-1 gap-2 md:grid-cols-6 text-xs items-end">
              <select
                value={opType}
                onChange={(e) => {
                  const t = e.target.value as OperationalRequestType
                  setOpType(t)
                  setOpUnit(
                    t === 'CAPACITY_EXPANSION'
                      ? 'beds'
                      : t === 'CROSS_DISTRICT_RELIEF'
                        ? 'meals / L'
                        : t === 'ROAD_CLOSURE_ALERT'
                          ? 'corridor'
                          : 'units',
                  )
                }}
                className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
              >
                <option value="CAPACITY_EXPANSION">Shelter Capacity</option>
                <option value="CROSS_DISTRICT_RELIEF">Cross-District Relief</option>
                <option value="EMERGENCY_RESOURCE">Emergency Resource</option>
                <option value="ROAD_CLOSURE_ALERT">Road Closure Alert</option>
              </select>
              <Input placeholder="Title" value={opTitle} onChange={(e) => setOpTitle(e.target.value)} required />
              <Input placeholder="Location / Road / Shelter" value={opLoc} onChange={(e) => setOpLoc(e.target.value)} required />
              <div className="flex gap-1.5">
                <Input type="number" min={0} placeholder="Qty" value={opQty} onChange={(e) => setOpQty(e.target.value)} className="w-20" />
                <Input placeholder="Unit" value={opUnit} onChange={(e) => setOpUnit(e.target.value)} />
              </div>
              <select
                value={opUrgency}
                onChange={(e) => setOpUrgency(e.target.value as 'CRITICAL' | 'HIGH' | 'MODERATE')}
                className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MODERATE">MODERATE</option>
              </select>
              {user.role === 'SUPER_ADMIN' ? (
                <select
                  value={opTargetState}
                  onChange={(e) => setOpTargetState(e.target.value)}
                  className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                >
                  {MONITORED_STATES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              ) : (
                <div
                  className="h-8 rounded-md border border-slate-800 bg-slate-900/80 px-2.5 flex items-center text-xs text-sky-200 truncate"
                  title="Locked to your assigned state jurisdiction"
                >
                  {user.state}
                </div>
              )}
              <Input
                className="md:col-span-4"
                placeholder="Justification / operational reason..."
                value={opReason}
                onChange={(e) => setOpReason(e.target.value)}
                required
              />
              <Button type="submit" size="sm" className="md:col-span-2">
                Submit Request
              </Button>
            </form>

            {opRequests.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No operational requests submitted yet.</p>
            ) : (
              <div className="space-y-2 max-h-[280px] overflow-y-auto">
                {opRequests.map((req) => (
                  <div key={req.id} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {req.title}{' '}
                        <span className="text-[10px] font-mono text-sky-300">
                          [{req.request_type.replace(/_/g, ' ')}]
                        </span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Badge variant={req.urgency_level === 'CRITICAL' ? 'destructive' : 'warning'} className="text-[9px]">
                          {req.urgency_level}
                        </Badge>
                        <Badge
                          variant={
                            req.status === 'APPROVED'
                              ? 'success'
                              : req.status === 'REJECTED'
                                ? 'destructive'
                                : 'warning'
                          }
                        >
                          {req.status}
                        </Badge>
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {req.requesting_district}, {req.requesting_state} → {req.target_state} · Location: {req.location_label} · Qty: {formatNumber(req.quantity)} {req.unit}
                    </div>
                    <div className="text-[11px] text-slate-300">{req.reason}</div>
                    {req.review_note && (
                      <div className="text-[10px] text-amber-300">
                        Decision note ({req.reviewed_by}): {req.review_note} {req.requester_notified ? '· Requester notified' : ''}
                      </div>
                    )}
                    {req.status === 'PENDING' &&
                      (user.role === 'SUPER_ADMIN' ||
                        (user.role === 'STATE_AUTHORITY' &&
                          req.requested_by_role === 'DISTRICT_AUTHORITY' &&
                          req.requesting_state === user.state)) && (
                        <div className="space-y-1.5 pt-1">
                          <Input
                            placeholder="Approval / rejection / info-needed reason..."
                            value={reviewNoteMap[req.id] ?? ''}
                            onChange={(e) => setReviewNoteMap((prev) => ({ ...prev, [req.id]: e.target.value }))}
                            className="h-7 text-[11px]"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => void handleReviewOpRequest(req.id, 'APPROVED')}>
                              <CheckCircle2 className="h-3 w-3 text-emerald-400" /> Approve
                            </Button>
                            <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => void handleReviewOpRequest(req.id, 'MORE_INFO_REQUIRED')}>
                              <HelpCircle className="h-3 w-3 text-amber-400" /> Request More Info
                            </Button>
                            <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => void handleReviewOpRequest(req.id, 'REJECTED')}>
                              <XCircle className="h-3 w-3 text-red-400" /> Reject
                            </Button>
                          </div>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Pending User Access Requests (CEO approves/rejects; State Authority tracks sent requests) */}
      {(user.role === 'SUPER_ADMIN' || user.role === 'STATE_AUTHORITY') && pendingAccounts.length > 0 && (
        <Card className="border-amber-500/35">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              {user.role === 'SUPER_ADMIN'
                ? `Pending User Access Requests from State Authorities (${pendingAccounts.length})`
                : `Sent User Access Requests — Awaiting Admin Approval (${pendingAccounts.length})`}
            </CardTitle>
            <CardDescription>
              {user.role === 'SUPER_ADMIN'
                ? 'Only ADMIN can approve and activate new State or Field user accounts.'
                : 'These requests stay inactive until ADMIN grants access.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendingAccounts.map((p) => (
              <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-white">
                    {p.full_name} <span className="font-normal text-slate-400">({p.designation})</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    {p.email} · {p.district}, {p.state}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={p.status === 'APPROVED' ? 'success' : p.status === 'REJECTED' ? 'destructive' : 'warning'}>
                    {p.status}
                  </Badge>
                  {p.status === 'PENDING_APPROVAL' && user.role === 'SUPER_ADMIN' && (
                    <>
                      <select
                        value={
                          assignRoleMap[p.id] ??
                          ((p as { requested_role?: 'STATE_AUTHORITY' | 'FIELD_OFFICER' }).requested_role === 'STATE_AUTHORITY'
                            ? 'STATE_AUTHORITY'
                            : 'FIELD_OFFICER')
                        }
                        onChange={(e) =>
                          setAssignRoleMap((prev) => ({
                            ...prev,
                            [p.id]: e.target.value as 'STATE_AUTHORITY' | 'FIELD_OFFICER',
                          }))
                        }
                        className="h-7 rounded border border-slate-700 bg-slate-900 px-1.5 text-[10px] text-slate-100"
                      >
                        <option value="STATE_AUTHORITY">State Authority</option>
                        <option value="FIELD_OFFICER">Field Officer</option>
                      </select>
                      <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => void handleReviewPending(p.id, 'approve')}>
                        <CheckCircle2 className="h-3 w-3 text-emerald-400" /> Approve
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => void handleReviewPending(p.id, 'reject')}>
                        <XCircle className="h-3 w-3 text-red-400" /> Reject
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* User Management (ADMIN creates directly; State Authority sends access request to Admin) */}
      {(user.role === 'SUPER_ADMIN' || user.role === 'STATE_AUTHORITY') && (() => {
        const visibleManagedUsers = users.filter((u) => u.role !== 'DISTRICT_AUTHORITY')
        return (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-sky-400" />
              User &amp; Role Management ({visibleManagedUsers.length} visible in scope)
            </CardTitle>
            <CardDescription>
              {user.role === 'SUPER_ADMIN'
                ? 'Exclusive ADMIN access: create or approve State & Field accounts across all 28 states & 8 UTs. Additional ADMIN accounts cannot be created.'
                : `State Authority (${user.state}) must send an access request to ADMIN. Accounts are activated only after ADMIN approves them.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={handleCreateUser} className="grid grid-cols-1 gap-2 sm:grid-cols-6 items-end text-xs">
              <Input placeholder="Email" value={nuEmail} onChange={(e) => setNuEmail(e.target.value)} required />
              <Input placeholder="Full name" value={nuName} onChange={(e) => setNuName(e.target.value)} required />
              <Input type="password" placeholder="Password (8+)" value={nuPassword} onChange={(e) => setNuPassword(e.target.value)} required />
              <select
                value={nuRole}
                onChange={(e) => setNuRole(e.target.value as UserRole)}
                className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
              >
                {user.role === 'SUPER_ADMIN' && <option value="STATE_AUTHORITY">State Authority</option>}
                <option value="FIELD_OFFICER">Field Officer</option>
              </select>
              {user.role === 'SUPER_ADMIN' ? (
                <select
                  value={nuState}
                  onChange={(e) => setNuState(e.target.value)}
                  className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                >
                  {MONITORED_STATES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              ) : (
                <select
                  value={nuDistrict}
                  onChange={(e) => setNuDistrict(e.target.value)}
                  required
                  className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                  aria-label={`District in ${user.state}`}
                >
                  {scopedDistricts.length === 0 ? (
                    <option value="">Loading {user.state} districts...</option>
                  ) : (
                    scopedDistricts.map((d) => (
                      <option key={d.id} value={d.district}>
                        {d.district}
                      </option>
                    ))
                  )}
                </select>
              )}
              <Button type="submit" size="sm">
                {user.role === 'SUPER_ADMIN' ? 'Create User' : 'Send Access to Admin'}
              </Button>
            </form>
            <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
              {visibleManagedUsers.map((u) => (
                <div key={u.id} className="rounded border border-slate-800 bg-slate-950/60 px-3 py-1.5 flex items-center justify-between text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-100 truncate">{u.name}</div>
                    <div className="text-[10px] font-mono text-slate-400 truncate">{u.email} · {u.jurisdiction_label}</div>
                  </div>
                  <Badge variant={ROLE_BADGE[u.role]} className="text-[9px] shrink-0">{u.role === 'SUPER_ADMIN' ? 'ADMIN' : u.role}</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        )
      })()}

      {/* Audit Logs */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Server-Side Security Audit Log ({auditLogs.length})</CardTitle>
          <CardDescription>Tracks logins, logouts, user creations, field submissions &amp; reviews scoped to your jurisdiction.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1 max-h-56 overflow-y-auto text-[11px] font-mono">
          {auditLogs.map((l) => (
            <div key={l.id} className="rounded border border-slate-800/80 bg-slate-950/60 px-2.5 py-1 flex flex-wrap justify-between gap-2">
              <span>
                <strong className="text-sky-300">{l.action}</strong> · {l.actor_email} ({l.actor_role}) — {l.detail}
              </span>
              <span className="text-slate-500">{new Date(l.timestamp).toLocaleTimeString()}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
