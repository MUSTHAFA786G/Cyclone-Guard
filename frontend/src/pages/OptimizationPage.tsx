import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, Cpu, Download, Play, TrendingDown, Users } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader, StatCard } from '@/components/ui/stat-card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { RecommendationsPanel } from '@/components/RecommendationsPanel'
import type { AuthUser, NationalSummaryPayload } from '@/lib/auth'
import { getBedStatus } from '@/lib/shelterStatus'
import type {
  CompletionTimeMetrics,
  OptimizationPlan,
  OptimizationRecommendation,
  ReliefDispatchItem,
  SolverPreference,
  SynchronizedPlanPayload,
  ThreeWayBenchmarkResponse,
} from '@/lib/types'
import { csvCell, downloadBlobFile, formatNumber, makeUniqueChartLabels } from '@/lib/utils'

interface OptimizationPageProps {
  plan: OptimizationPlan
  syncPlan?: SynchronizedPlanPayload | null
  authUser?: AuthUser | null
  nationalSummary?: NationalSummaryPayload | null
  demandMultiplier: number
  riskWeight: number
  solverPref: SolverPreference
  optimizing: boolean
  recommendations: OptimizationRecommendation[]
  completionMetrics: CompletionTimeMetrics | null
  reliefDispatches: ReliefDispatchItem[]
  planStatus: 'draft' | 'approved' | 'revised'
  benchmarkResult: ThreeWayBenchmarkResponse | null
  benchmarkLoading: boolean
  onDemandChange: (v: number) => void
  onRiskWeightChange: (v: number) => void
  onSolverChange: (s: SolverPreference) => void
  onRunNow: () => void
  onApprovePlan: () => void
  onRunBenchmark: () => void
  onJumpToRoute: (routeId: string) => void
}

export function OptimizationPage({
  plan,
  syncPlan = null,
  authUser = null,
  nationalSummary = null,
  demandMultiplier,
  riskWeight,
  solverPref,
  optimizing,
  completionMetrics,
  reliefDispatches,
  planStatus,
  benchmarkResult,
  benchmarkLoading,
  onDemandChange,
  onRiskWeightChange,
  onSolverChange,
  onRunNow,
  onApprovePlan,
  onRunBenchmark,
  onJumpToRoute,
}: OptimizationPageProps) {
  const isSuperAdmin = !authUser || authUser.role === 'SUPER_ADMIN'
  const scopedState = isSuperAdmin ? null : (authUser?.state ?? null)
  const scopedDistrict = isSuperAdmin ? null : (authUser?.district ?? null)

  const [adminMode, setAdminMode] = useState<'national' | 'active'>('national')
  const [adminStatePick, setAdminStatePick] = useState<string>('ALL')
  const useNatOpt = Boolean(isSuperAdmin && nationalSummary && adminMode === 'national')
  const natStateRow = useMemo(() => {
    if (!useNatOpt || !nationalSummary || adminStatePick === 'ALL') return null
    return nationalSummary.by_state.find((s) => s.state === adminStatePick) ?? null
  }, [useNatOpt, nationalSummary, adminStatePick])

  const placeLabel = scopedDistrict
    ? `${scopedDistrict}, ${scopedState}`
    : scopedState
      ? scopedState
      : useNatOpt
        ? adminStatePick !== 'ALL'
          ? adminStatePick
          : 'India (28 States & 8 UTs)'
        : 'Active Cyclone Storm'

  const matchesScope = (st?: string, dist?: string) => {
    if (isSuperAdmin) return true
    if (scopedState && (st ?? '').toLowerCase() !== scopedState.toLowerCase()) return false
    if (scopedDistrict && (dist ?? '').toLowerCase() !== scopedDistrict.toLowerCase()) return false
    return true
  }

  const scopedVillages = useMemo(
    () => (syncPlan?.villages ?? []).filter((v) => matchesScope(v.state, v.district)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syncPlan?.villages, isSuperAdmin, scopedState, scopedDistrict],
  )
  const scopedShelters = useMemo(
    () => (syncPlan?.shelters ?? []).filter((s) => matchesScope(s.state, s.district)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syncPlan?.shelters, isSuperAdmin, scopedState, scopedDistrict],
  )
  const scopedAllocations = useMemo(
    () => (syncPlan?.allocations ?? []).filter((a) => matchesScope(a.state, a.district)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syncPlan?.allocations, isSuperAdmin, scopedState, scopedDistrict],
  )
  const scopedReliefRows = useMemo(
    () => (syncPlan?.relief.per_shelter ?? []).filter((r) => matchesScope(r.state, r.district)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syncPlan?.relief.per_shelter, isSuperAdmin, scopedState, scopedDistrict],
  )

  const totalTarget = scopedVillages.reduce((s, v) => s + v.estimated_evac_requirement, 0)
  const totalAssigned = scopedAllocations.reduce((s, a) => s + a.assigned_evacuees, 0)
  const totalUnassigned = Math.max(0, totalTarget - totalAssigned)
  const coveragePct = totalTarget > 0 ? Math.min(100, Number(((totalAssigned / totalTarget) * 100).toFixed(1))) : 100
  const avgEta = scopedAllocations.length > 0
    ? Number((scopedAllocations.reduce((s, a) => s + (a.travel_min ?? 0), 0) / scopedAllocations.length).toFixed(1))
    : 0
  const maxEta = scopedAllocations.length > 0
    ? Math.max(...scopedAllocations.map((a) => a.travel_min ?? 0))
    : 0
  const totalPersonKm = Math.round(
    scopedAllocations.reduce((s, a) => s + a.assigned_evacuees * (a.distance_km ?? 0), 0),
  )

  const scopedRecommendations = useMemo<OptimizationRecommendation[]>(() => {
    const out: OptimizationRecommendation[] = []
    const crit = scopedVillages
      .filter((v) => ['CRITICAL', 'VERY HIGH'].includes((v.risk_category ?? v.cyclone_exposure_level).toUpperCase()))
      .sort((a, b) => a.distance_to_track_km - b.distance_to_track_km)[0]
    if (crit) {
      out.push({
        id: `opt-crit-${crit.id}`,
        category: 'priority',
        severity: 'critical',
        title: `Prioritize ${crit.name} (${crit.district})`,
        detail: `${crit.distance_to_track_km} km from cyclone track · est. ${formatNumber(crit.estimated_evac_requirement)} evacuees.`,
        action_label: 'Priority 1',
      })
    }
    for (const sh of scopedShelters.filter((s) => s.capacity_shortage > 0).slice(0, 2)) {
      out.push({
        id: `opt-cap-${sh.id}`,
        category: 'capacity',
        severity: 'critical',
        title: `Add +${formatNumber(sh.capacity_shortage)} beds in ${sh.district}`,
        detail: `${sh.name} at capacity (${formatNumber(sh.assigned_occupancy)} / ${formatNumber(sh.capacity)}).`,
        action_label: 'Shortage',
      })
    }
    const foodShort = [...scopedReliefRows].sort((a, b) => b.food_shortage - a.food_shortage)[0]
    if (foodShort && foodShort.food_shortage > 0) {
      out.push({
        id: `opt-food-${foodShort.shelter_id}`,
        category: 'relief',
        severity: 'warning',
        title: `Send +${formatNumber(foodShort.food_shortage)} meals to ${foodShort.district}`,
        detail: `${foodShort.shelter_name} projected food shortfall.`,
        action_label: 'Food Dispatch',
      })
    }
    const fullSh = scopedShelters.find(
      (s) => getBedStatus({ totalBeds: s.total_beds ?? s.capacity, occupiedBeds: s.occupied_beds ?? s.assigned_occupancy, operationalStatus: s.operational_status }).status === 'FULL',
    )
    if (fullSh) {
      out.push({
        id: `opt-full-${fullSh.id}`,
        category: 'shelter',
        severity: 'warning',
        title: `Stop intake at ${fullSh.name}`,
        detail: `RED status (0 beds available). Route incoming evacuees to alternate hubs in ${fullSh.district}.`,
        action_label: 'Full Hub',
      })
    }
    if (out.length === 0) {
      out.push({
        id: 'opt-nom',
        category: 'nominal',
        severity: 'info',
        title: `Optimization nominal for ${placeLabel}`,
        detail: `${formatNumber(totalAssigned)} evacuees allocated within operational shelter capacities.`,
        action_label: 'Nominal',
      })
    }
    return out
  }, [scopedVillages, scopedShelters, scopedReliefRows, totalAssigned, placeLabel])

  const routeSlice = scopedAllocations.slice(0, 12)
  const vShort = makeUniqueChartLabels(routeSlice.map((a) => a.village_name), 11)
  const sShort = makeUniqueChartLabels(routeSlice.map((a) => a.shelter_name), 11)
  const etaChartData = routeSlice.map((a, i) => ({
    label: `${vShort[i]}→${sShort[i]}`,
    fullLabel: `${a.village_name} → ${a.shelter_name} (${a.district}, ${a.state})`,
    eta: a.travel_min ?? 0,
    evacuees: a.assigned_evacuees,
  }))

  const exportCsv = () => {
    const header = ['Settlement', 'State', 'District', 'Assigned Shelter', 'Evacuees', 'Distance (km)', 'ETA (min)', 'Priority']
    const rows = scopedAllocations.map((a) => [
      csvCell(a.village_name),
      csvCell(a.state),
      csvCell(a.district),
      csvCell(a.shelter_name),
      a.assigned_evacuees,
      a.distance_km ?? 0,
      a.travel_min ?? 0,
      a.priority,
    ])
    const csv = [header.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n')
    downloadBlobFile(
      `cycloneguard-optimization-${placeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`,
      csv,
      'text/csv;charset=utf-8;',
    )
  }

  const displayTarget = useNatOpt
    ? (natStateRow ? natStateRow.evacuation_demand : nationalSummary!.totals.evacuation_demand)
    : totalTarget
  const displayAssigned = useNatOpt
    ? (natStateRow ? natStateRow.occupied_beds : nationalSummary!.totals.occupied_beds)
    : totalAssigned
  const displayUnassigned = useNatOpt
    ? Math.max(0, displayTarget - displayAssigned)
    : totalUnassigned
  const displayCoveragePct =
    displayTarget > 0 ? Math.min(100, Number(((displayAssigned / displayTarget) * 100).toFixed(1))) : 100
  const displayShelterCount = useNatOpt
    ? (natStateRow ? natStateRow.shelter_count : nationalSummary!.shelters_count)
    : scopedShelters.length
  const displayRouteCount = useNatOpt
    ? (natStateRow ? natStateRow.road_count : nationalSummary!.roads_count)
    : scopedAllocations.length

  const natTableRows = useMemo(() => {
    if (!useNatOpt || !nationalSummary) return []
    const rows = natStateRow ? [natStateRow] : nationalSummary.by_state
    return [...rows].sort((a, b) => b.evacuation_demand - a.evacuation_demand)
  }, [useNatOpt, nationalSummary, natStateRow])

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Evacuation Optimization — ${placeLabel}`}
        description={`Capacity-constrained settlement-to-shelter allocation synced strictly to ${placeLabel}.`}
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="success">{plan.solver_used}</Badge>
            <Badge variant={planStatus === 'approved' ? 'success' : planStatus === 'revised' ? 'warning' : 'secondary'}>
              {planStatus === 'approved' ? 'Plan Approved' : planStatus === 'revised' ? 'Revised — Pending Review' : 'Draft Plan'}
            </Badge>
          </div>
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            {planStatus !== 'approved' && (
              <Button variant="outline" size="sm" onClick={onApprovePlan}>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Approve Plan
              </Button>
            )}
            <Button size="sm" onClick={onRunNow} disabled={optimizing} className="font-semibold shadow-lg shadow-sky-500/20">
              <Play className="h-3.5 w-3.5" /> {optimizing ? 'Generating...' : 'GENERATE OPTIMIZED EVACUATION PLAN'}
            </Button>
          </>
        }
      />

      {/* ADMIN Scope Toggle: All 36 States & UTs vs Active Cyclone Storm */}
      {isSuperAdmin && nationalSummary && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/35 bg-slate-950/90 px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setAdminMode('national')}
                className={`cursor-pointer rounded px-2.5 py-1 font-medium ${
                  adminMode === 'national' ? 'bg-sky-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                All 36 States &amp; UTs
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminMode('active')
                  setAdminStatePick('ALL')
                }}
                className={`cursor-pointer rounded px-2.5 py-1 font-medium ${
                  adminMode === 'active' ? 'bg-amber-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                Active Cyclone Storm
              </button>
            </div>
            {useNatOpt && (
              <select
                value={adminStatePick}
                onChange={(e) => setAdminStatePick(e.target.value)}
                className="h-8 rounded-md border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-100"
              >
                <option value="ALL">All 36 States &amp; UTs (National Totals)</option>
                {nationalSummary.by_state.map((st) => (
                  <option key={st.state} value={st.state}>{st.state}</option>
                ))}
              </select>
            )}
          </div>
          <span className="font-mono text-[10px] text-sky-300">
            {useNatOpt
              ? `${nationalSummary.verified_boundary_districts} districts · ${formatNumber(nationalSummary.settlements_count)} settlements · ${formatNumber(nationalSummary.shelters_count)} shelters`
              : `Active Storm: ${formatNumber(totalAssigned)}/${formatNumber(totalTarget)} (${coveragePct}%)`}
          </span>
        </div>
      )}

      {/* Solver Parameters */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 gap-4 md:grid-cols-3 items-center">
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-300">Demand Surge Multiplier</span>
              <span className="font-mono text-sky-300 font-semibold">{demandMultiplier.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.7}
              max={1.5}
              step={0.05}
              value={demandMultiplier}
              onChange={(e) => onDemandChange(Number(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-300">Storm Risk Penalty Weight</span>
              <span className="font-mono text-amber-300 font-semibold">{riskWeight.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0}
              max={2.5}
              step={0.1}
              value={riskWeight}
              onChange={(e) => onRiskWeightChange(Number(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-300">Classical Solver Engine</label>
            <select
              value={solverPref}
              onChange={(e) => onSolverChange(e.target.value as SolverPreference)}
              className="w-full h-8 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="auto">Auto (OR-Tools → NetworkX fallback)</option>
              <option value="ortools">OR-Tools SimpleMinCostFlow</option>
              <option value="networkx">NetworkX min_cost_flow</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Scoped / National Metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          label={useNatOpt ? 'Assigned / Occupied (All)' : 'Assigned Population'}
          value={formatNumber(displayAssigned)}
          sub={`of ${formatNumber(displayTarget)} (${displayCoveragePct}%)`}
          icon={<Users className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label={useNatOpt ? 'Unmet Demand Gap' : 'Unassigned Population'}
          value={formatNumber(displayUnassigned)}
          sub={displayUnassigned > 0 ? 'Capacity shortage' : 'All demand allocated'}
          icon={<AlertTriangle className="h-4 w-4" />}
          accent={displayUnassigned > 0 ? 'red' : 'emerald'}
        />
        <StatCard
          label={useNatOpt ? 'Total Shelters' : 'Active Shelters'}
          value={formatNumber(displayShelterCount)}
          sub={`Scope: ${placeLabel}`}
          icon={<TrendingDown className="h-4 w-4" />}
          accent="amber"
        />
        <StatCard
          label="Avg / Max ETA"
          value={`${avgEta} min`}
          sub={`Max ${maxEta}m · ${formatNumber(totalPersonKm)} p·km`}
          icon={<Clock className="h-4 w-4" />}
          accent="emerald"
        />
        <div className="col-span-2 lg:col-span-1">
          <StatCard
            label={useNatOpt ? 'Total Road Segments' : 'Active Routes'}
            value={formatNumber(displayRouteCount)}
            sub={useNatOpt ? `${natStateRow ? natStateRow.safe_routes : nationalSummary?.route_counts?.SAFE ?? 0} SAFE routes` : `Sync v${syncPlan?.sync_version ?? 0}`}
            icon={<Cpu className="h-4 w-4" />}
            accent="violet"
          />
        </div>
      </div>

      {/* All-India State- & UT-Wise Optimization Summary (ADMIN) */}
      {useNatOpt && natTableRows.length > 0 && (
        <Card className="border-sky-500/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              State- &amp; UT-Wise Evacuation Optimization Summary ({natTableRows.length} {natTableRows.length === 1 ? 'Entity' : 'Entities'})
            </CardTitle>
            <CardDescription>
              Summed demand, capacity, beds, and route readiness across all 28 States &amp; 8 UTs (752 verified districts · demo baseline).
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto max-h-[400px] overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>State / UT</TableHead>
                  <TableHead className="text-right">Districts</TableHead>
                  <TableHead className="text-right">Population</TableHead>
                  <TableHead className="text-right">Evac Demand</TableHead>
                  <TableHead className="text-right">Total Beds</TableHead>
                  <TableHead className="text-right">Occupied</TableHead>
                  <TableHead className="text-right">Available</TableHead>
                  <TableHead className="text-right">Safe / Risk / Closed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {natTableRows.map((st) => (
                  <TableRow key={st.state}>
                    <TableCell className="font-semibold text-slate-100">
                      {st.state}
                      <span className="ml-1.5 text-[10px] font-mono text-slate-400">{st.state_id}</span>
                    </TableCell>
                    <TableCell className="text-right font-mono text-slate-300">{st.district_count}</TableCell>
                    <TableCell className="text-right font-mono text-slate-200">{formatNumber(st.estimated_population)}</TableCell>
                    <TableCell className="text-right font-mono text-amber-300">{formatNumber(st.evacuation_demand)}</TableCell>
                    <TableCell className="text-right font-mono text-sky-300">{formatNumber(st.total_shelter_capacity)}</TableCell>
                    <TableCell className="text-right font-mono text-slate-200">{formatNumber(st.occupied_beds)}</TableCell>
                    <TableCell className={`text-right font-mono ${st.available_beds > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {formatNumber(st.available_beds)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-[11px]">
                      <span className="text-emerald-400">{st.safe_routes}</span> /{' '}
                      <span className="text-orange-400">{st.high_risk_routes}</span> /{' '}
                      <span className="text-red-400">{st.closed_routes}</span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Scoped AI Recommendations */}
      <RecommendationsPanel
        recommendations={scopedRecommendations}
        completion={completionMetrics}
        dispatches={isSuperAdmin ? reliefDispatches : []}
      />

      {/* 3-Way Algorithm Benchmark (CEO / Super Admin lab benchmark only) */}
      {isSuperAdmin && (
        <Card className="border-violet-500/30">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
            <div>
              <CardTitle>3-Way Benchmark: Greedy vs. Classical vs. Hybrid Quantum (ADMIN Lab)</CardTitle>
              <CardDescription>
                Runs on the fixed 4-qubit Qiskit CPU simulator subproblem &amp; classical benchmark instance.
              </CardDescription>
            </div>
            <Button variant="quantum" size="sm" onClick={onRunBenchmark} disabled={benchmarkLoading}>
              <Cpu className="h-3.5 w-3.5" /> {benchmarkLoading ? 'Benchmarking...' : 'Run 3-Way Benchmark'}
            </Button>
          </CardHeader>
          {benchmarkResult && (
            <CardContent className="space-y-2 p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-y border-slate-800 bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-2">Algorithm</th>
                      <th className="px-3 py-2">Scope</th>
                      <th className="px-3 py-2 text-right">Travel Cost</th>
                      <th className="px-3 py-2 text-right">Completion</th>
                      <th className="px-3 py-2 text-right">Capacity OK</th>
                      <th className="px-3 py-2 text-right">Unassigned</th>
                      <th className="px-4 py-2 text-right">Time (ms)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {benchmarkResult.rows.map((r) => (
                      <tr key={r.method}>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-100">{r.method}</div>
                          <div className="text-[10px] text-slate-400">{r.notes}</div>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-300">{r.scope}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-white">{r.total_travel_cost ?? '—'}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-sky-300">{r.completion_time_min !== null ? `${r.completion_time_min}m` : 'N/A (4q)'}</td>
                        <td className="px-3 py-2.5 text-right">
                          <Badge variant={r.capacity_compliant ? 'success' : 'warning'}>{r.capacity_compliant ? 'Yes' : 'Check'}</Badge>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">{r.unassigned}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-300">{r.compute_time_ms ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 pb-3 text-[10px] text-slate-400">{benchmarkResult.honesty_note}</div>
            </CardContent>
          )}
        </Card>
      )}

      {/* Scoped Corridor ETA Chart */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle>Corridor Travel Time Distribution — {placeLabel}</CardTitle>
          <CardDescription className="mt-1">Top settlement-to-shelter allocations inside {placeLabel} (estimated travel duration in minutes).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-0">
          {etaChartData.length === 0 ? (
            <div className="h-[360px] flex items-center justify-center text-xs text-slate-400">
              No active evacuation routes in {placeLabel} under this scenario.
            </div>
          ) : (
            <>
              <div style={{ height: Math.max(420, etaChartData.length * 36 + 52) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={etaChartData} layout="vertical" margin={{ top: 10, right: 26, left: 10, bottom: 38 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fill: '#cbd5e1', fontSize: 11 }}
                      axisLine={{ stroke: '#334155' }}
                      tickLine={false}
                      unit=" min"
                      label={{ value: 'Estimated Travel Time (Minutes)', position: 'insideBottom', offset: -22, fill: '#94a3b8', fontSize: 12 }}
                    />
                    <YAxis type="category" dataKey="label" width={205} tick={{ fill: '#e2e8f0', fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
                    <Tooltip
                      contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }}
                      labelFormatter={(_lbl, payload) => String(payload?.[0]?.payload?.fullLabel ?? _lbl)}
                      formatter={(val) => [`${val} min`, 'Estimated Travel Time']}
                    />
                    <Bar dataKey="eta" name="Travel ETA (min)" fill="#38bdf8" radius={[0, 4, 4, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="rounded-lg border border-slate-800/90 bg-slate-950/75 px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-200">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-sm bg-sky-400" /> Blue: Estimated evacuation travel duration (minutes)
                </span>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Scoped Allocation Manifest */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Settlement → Shelter Allocation Manifest — {placeLabel} ({scopedAllocations.length} routes)</CardTitle>
          <CardDescription>Click any route row to view on the Evacuation Map.</CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Origin Settlement</TableHead>
                <TableHead>District / State</TableHead>
                <TableHead>Assigned Shelter</TableHead>
                <TableHead className="text-right">Evacuees</TableHead>
                <TableHead className="text-right">Distance</TableHead>
                <TableHead className="text-right">ETA</TableHead>
                <TableHead>Priority</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {scopedAllocations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-xs text-slate-400">
                    No active allocations for {placeLabel} under the current scenario.
                  </TableCell>
                </TableRow>
              ) : (
                scopedAllocations.map((a) => (
                  <TableRow
                    key={`${a.village_id}->${a.shelter_id}`}
                    onClick={() => onJumpToRoute(`${a.village_id}->${a.shelter_id}`)}
                    className="cursor-pointer"
                  >
                    <TableCell className="font-semibold text-slate-100">{a.village_name}</TableCell>
                    <TableCell className="text-[11px] text-slate-300">{a.district}, {a.state}</TableCell>
                    <TableCell className="text-sky-300">{a.shelter_name}</TableCell>
                    <TableCell className="text-right font-mono font-bold text-white">{formatNumber(a.assigned_evacuees)}</TableCell>
                    <TableCell className="text-right font-mono">{a.distance_km ?? '?'} km</TableCell>
                    <TableCell className="text-right font-mono">{a.travel_min ?? '?'} min</TableCell>
                    <TableCell>
                      <Badge variant={a.priority === 1 ? 'destructive' : a.priority === 2 ? 'warning' : 'secondary'}>
                        P{a.priority}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
