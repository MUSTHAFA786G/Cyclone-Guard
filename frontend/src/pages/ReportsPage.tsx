import { useMemo, useState } from 'react'
import { Database, Download, FileJson, Printer, ShieldCheck } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/stat-card'
import type { AuthUser, NationalSummaryPayload } from '@/lib/auth'
import { getBedStatus } from '@/lib/shelterStatus'
import type {
  HealthStatus,
  OptimizationPlan,
  RegionPayload,
  ReliefReport,
  SavedRunRecord,
  SynchronizedPlanPayload,
} from '@/lib/types'
import { csvCell, downloadBlobFile, formatNumber, makeUniqueChartLabels } from '@/lib/utils'

interface ReportsPageProps {
  region: RegionPayload
  plan: OptimizationPlan
  relief: ReliefReport
  syncPlan?: SynchronizedPlanPayload | null
  authUser?: AuthUser | null
  nationalSummary?: NationalSummaryPayload | null
  health: HealthStatus | null
  backendOnline: boolean
  isSupabaseConfigured: boolean
  savedRuns: SavedRunRecord[]
  runStorage: 'supabase' | 'local'
  onSaveSnapshot: () => void
}

export function ReportsPage({
  syncPlan = null,
  authUser = null,
  nationalSummary = null,
  health,
  backendOnline,
  isSupabaseConfigured,
  savedRuns,
  runStorage,
  onSaveSnapshot,
}: ReportsPageProps) {
  const isSuperAdmin = !authUser || authUser.role === 'SUPER_ADMIN'
  const scopedState = isSuperAdmin ? null : (authUser?.state ?? null)
  const scopedDistrict = isSuperAdmin ? null : (authUser?.district ?? null)

  const [adminMode, setAdminMode] = useState<'national' | 'active'>('national')
  const [adminStatePick, setAdminStatePick] = useState<string>('ALL')
  const useNatReports = Boolean(isSuperAdmin && nationalSummary && adminMode === 'national')
  const natStateRow = useMemo(() => {
    if (!useNatReports || !nationalSummary || adminStatePick === 'ALL') return null
    return nationalSummary.by_state.find((s) => s.state === adminStatePick) ?? null
  }, [useNatReports, nationalSummary, adminStatePick])

  const placeLabel = scopedDistrict
    ? `${scopedDistrict}, ${scopedState}`
    : scopedState
      ? scopedState
      : useNatReports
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

  // Chart 1: All-India state/UT population vs evacuation demand for ADMIN; scoped districts otherwise
  const districtExposureData = useMemo(() => {
    if (useNatReports && nationalSummary) {
      const rows = natStateRow ? [natStateRow] : [...nationalSummary.by_state].sort((a, b) => b.estimated_population - a.estimated_population).slice(0, 14)
      const labels = makeUniqueChartLabels(rows.map((r) => r.state), 14)
      return rows.map((r, i) => ({
        name: labels[i],
        fullName: `${r.state} (${r.district_count} districts · ${r.settlement_count} settlements)`,
        population: r.estimated_population,
        evacDemand: r.evacuation_demand,
      }))
    }
    const byDist = new Map<string, { pop: number; evac: number }>()
    for (const v of scopedVillages) {
      const k = isSuperAdmin ? `${v.district} (${v.state.slice(0, 2).toUpperCase()})` : v.district
      const cur = byDist.get(k) ?? { pop: 0, evac: 0 }
      cur.pop += v.estimated_population
      cur.evac += v.estimated_evac_requirement
      byDist.set(k, cur)
    }
    const entries = [...byDist.entries()].slice(0, 12)
    const labels = makeUniqueChartLabels(entries.map(([k]) => k), 14)
    return entries.map(([fullName, val], i) => ({
      name: labels[i],
      fullName,
      population: val.pop,
      evacDemand: val.evac,
    }))
  }, [useNatReports, nationalSummary, natStateRow, scopedVillages, isSuperAdmin])

  // Chart 2: All-India state/UT shelter utilization (%) for ADMIN; scoped shelters otherwise
  const shelterUtilData = useMemo(() => {
    if (useNatReports && nationalSummary) {
      const rows = natStateRow ? [natStateRow] : [...nationalSummary.by_state].sort((a, b) => b.total_shelter_capacity - a.total_shelter_capacity).slice(0, 14)
      const labels = makeUniqueChartLabels(rows.map((r) => r.state), 16)
      return rows.map((r, i) => {
        const pct = r.total_shelter_capacity > 0 ? Number(((r.occupied_beds / r.total_shelter_capacity) * 100).toFixed(1)) : 0
        const color = r.available_beds === 0 ? '#ef4444' : pct >= 75 ? '#eab308' : '#10b981'
        return {
          name: labels[i],
          fullName: `${r.state} (${formatNumber(r.occupied_beds)} / ${formatNumber(r.total_shelter_capacity)} beds)`,
          utilization: pct,
          color,
        }
      })
    }
    const slice = scopedShelters.slice(0, 12)
    const labels = makeUniqueChartLabels(slice.map((s) => s.name), 14)
    return slice.map((s, i) => {
      const bed = getBedStatus({
        totalBeds: s.total_beds ?? s.capacity,
        occupiedBeds: s.occupied_beds ?? s.assigned_occupancy,
        operationalStatus: s.operational_status,
      })
      return {
        name: labels[i],
        fullName: s.name,
        utilization: bed.occupancyPct,
        color: bed.hex,
      }
    })
  }, [useNatReports, nationalSummary, natStateRow, scopedShelters])

  const totalEvac = useNatReports
    ? (natStateRow ? natStateRow.evacuation_demand : nationalSummary!.totals.evacuation_demand)
    : scopedVillages.reduce((s, v) => s + v.estimated_evac_requirement, 0)
  const totalAssigned = useNatReports
    ? (natStateRow ? natStateRow.occupied_beds : nationalSummary!.totals.occupied_beds)
    : scopedAllocations.reduce((s, a) => s + a.assigned_evacuees, 0)
  const foodReq = scopedReliefRows.reduce((s, r) => s + r.food_required, 0)
  const waterReq = scopedReliefRows.reduce((s, r) => s + r.water_required, 0)

  const exportJson = () => {
    const report = useNatReports && nationalSummary
      ? {
          generated_at: new Date().toISOString(),
          jurisdiction: placeLabel,
          dataset: nationalSummary.data_label,
          totals: natStateRow ?? nationalSummary.totals,
          by_state: natStateRow ? [natStateRow] : nationalSummary.by_state,
        }
      : {
          generated_at: new Date().toISOString(),
          jurisdiction: placeLabel,
          scenario: syncPlan?.scenario_name ?? 'Active Scenario',
          summary: {
            settlements: scopedVillages.length,
            shelters: scopedShelters.length,
            estimated_evacuees: totalEvac,
            assigned_evacuees: totalAssigned,
            food_required_meals: foodReq,
            water_required_liters: waterReq,
          },
          assignments: scopedAllocations.map((a) => ({
            settlement: a.village_name,
            state: a.state,
            district: a.district,
            shelter: a.shelter_name,
            evacuees: a.assigned_evacuees,
            distance_km: a.distance_km,
            travel_min: a.travel_min,
          })),
        }
    downloadBlobFile(
      `cycloneguard-report-${placeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`,
      JSON.stringify(report, null, 2),
      'application/json;charset=utf-8;',
    )
  }

  const exportCsv = () => {
    if (useNatReports && nationalSummary) {
      const rowsSrc = natStateRow ? [natStateRow] : nationalSummary.by_state
      const header = ['State / UT', 'Code', 'Districts', 'Settlements', 'Shelters', 'Population', 'Evac Demand', 'Total Beds', 'Occupied Beds', 'Available Beds', 'Safe Routes', 'High-Risk Routes', 'Closed Routes']
      const rows = rowsSrc.map((s) => [
        csvCell(s.state),
        csvCell(s.state_id),
        s.district_count,
        s.settlement_count,
        s.shelter_count,
        s.estimated_population,
        s.evacuation_demand,
        s.total_shelter_capacity,
        s.occupied_beds,
        s.available_beds,
        s.safe_routes,
        s.high_risk_routes,
        s.closed_routes,
      ])
      const csv = [header.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n')
      downloadBlobFile(
        `cycloneguard-national-report-${placeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`,
        csv,
        'text/csv;charset=utf-8;',
      )
      return
    }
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
      `cycloneguard-report-${placeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`,
      csv,
      'text/csv;charset=utf-8;',
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Reports & Analytics — ${placeLabel}`}
        description={`District exposure, shelter utilization, saved run logs & exportable incident brief strictly scoped to ${placeLabel}.`}
        badge={<Badge variant="default">{runStorage === 'supabase' ? 'Supabase Cloud' : 'Local History'}</Badge>}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={onSaveSnapshot}>
              <Database className="h-3.5 w-3.5" /> Save Current Run
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button variant="outline" size="sm" onClick={exportJson}>
              <FileJson className="h-3.5 w-3.5" /> Export JSON
            </Button>
            <Button size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" /> Print Brief
            </Button>
          </>
        }
      />

      {/* ADMIN Scope Toggle & National Totals Strip */}
      {isSuperAdmin && nationalSummary && (
        <div className="space-y-2.5">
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
              {useNatReports && (
                <select
                  value={adminStatePick}
                  onChange={(e) => setAdminStatePick(e.target.value)}
                  className="h-8 rounded-md border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-100"
                >
                  <option value="ALL">All 36 States &amp; UTs (National Report)</option>
                  {nationalSummary.by_state.map((st) => (
                    <option key={st.state} value={st.state}>{st.state}</option>
                  ))}
                </select>
              )}
            </div>
            <span className="font-mono text-[10px] text-sky-300">
              {useNatReports
                ? `${formatNumber(natStateRow ? natStateRow.district_count : nationalSummary.verified_boundary_districts)} districts · ${formatNumber(natStateRow ? natStateRow.settlement_count : nationalSummary.settlements_count)} settlements · ${formatNumber(natStateRow ? natStateRow.shelter_count : nationalSummary.shelters_count)} shelters`
                : `Active Storm: ${scopedVillages.length} settlements · ${scopedShelters.length} shelters`}
            </span>
          </div>
          {useNatReports && (
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5 text-xs">
              <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Population</div>
                <div className="font-mono text-base font-bold text-white">
                  {formatNumber(natStateRow ? natStateRow.estimated_population : nationalSummary.totals.estimated_population)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Evac Demand</div>
                <div className="font-mono text-base font-bold text-amber-300">
                  {formatNumber(natStateRow ? natStateRow.evacuation_demand : nationalSummary.totals.evacuation_demand)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Total Beds</div>
                <div className="font-mono text-base font-bold text-sky-300">
                  {formatNumber(natStateRow ? natStateRow.total_shelter_capacity : nationalSummary.totals.total_shelter_capacity)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Occupied / Avail</div>
                <div className="font-mono text-base font-bold text-emerald-300">
                  {formatNumber(natStateRow ? natStateRow.occupied_beds : nationalSummary.totals.occupied_beds)} / {formatNumber(natStateRow ? natStateRow.available_beds : nationalSummary.totals.available_beds)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Road Segments</div>
                <div className="font-mono text-base font-bold text-violet-300">
                  {formatNumber(natStateRow ? natStateRow.road_count : nationalSummary.roads_count)}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>District Exposure &amp; Evacuation Demand — {placeLabel}</CardTitle>
            <CardDescription className="mt-1">Population at risk vs. estimated evacuees inside {placeLabel}.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 pt-0">
            {districtExposureData.length === 0 ? (
              <div className="h-[380px] flex items-center justify-center text-xs text-slate-400">
                No exposed districts in {placeLabel} under the current scenario.
              </div>
            ) : (
              <>
                <div className="h-[390px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={districtExposureData} margin={{ top: 14, right: 20, left: 14, bottom: 72 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: '#e2e8f0', fontSize: 11 }} angle={-28} textAnchor="end" interval={0} axisLine={{ stroke: '#334155' }} tickLine={false} height={64} />
                      <YAxis tick={{ fill: '#cbd5e1', fontSize: 11 }} axisLine={false} tickLine={false} label={{ value: 'Persons', angle: -90, position: 'insideLeft', fill: '#94a3b8', fontSize: 12 }} />
                      <Tooltip
                        contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }}
                        labelFormatter={(_lbl, payload) => String(payload?.[0]?.payload?.fullName ?? _lbl)}
                        formatter={(val, name) => [`${formatNumber(Number(val ?? 0))} persons`, name]}
                      />
                      <Bar dataKey="population" name="Est. Population" fill="#f97316" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="evacDemand" name="Evacuation Demand" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-slate-950/75 px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-200">
                  <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-orange-500" /> Orange: Est. Population at risk (persons)</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-sky-400" /> Blue: Evacuation Demand (persons)</span>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Shelter Utilization (%) — {placeLabel}</CardTitle>
            <CardDescription className="mt-1">Single-source-of-truth bed status colors across shelters inside {placeLabel}.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 pt-0">
            {shelterUtilData.length === 0 ? (
              <div className="h-[380px] flex items-center justify-center text-xs text-slate-400">
                No shelters active in {placeLabel} under the current scenario.
              </div>
            ) : (
              <>
                <div style={{ height: Math.max(390, shelterUtilData.length * 34 + 50) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={shelterUtilData} layout="vertical" margin={{ top: 10, right: 24, left: 10, bottom: 38 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                      <XAxis
                        type="number"
                        domain={[0, 100]}
                        unit="%"
                        tick={{ fill: '#cbd5e1', fontSize: 11 }}
                        axisLine={{ stroke: '#334155' }}
                        tickLine={false}
                        label={{ value: 'Occupancy %', position: 'insideBottom', offset: -22, fill: '#94a3b8', fontSize: 12 }}
                      />
                      <YAxis type="category" dataKey="name" width={190} tick={{ fill: '#e2e8f0', fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
                      <Tooltip
                        contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }}
                        labelFormatter={(_lbl, payload) => String(payload?.[0]?.payload?.fullName ?? _lbl)}
                        formatter={(val) => [`${val}%`, 'Bed Utilization']}
                      />
                      <Bar dataKey="utilization" name="Occupancy %" radius={[0, 4, 4, 0]} barSize={18}>
                        {shelterUtilData.map((d) => (
                          <Cell key={d.fullName} fill={d.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-slate-950/75 px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-slate-200">
                  <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-emerald-500" /> Green: Open (&lt;75%)</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-yellow-400" /> Yellow: Near-Full (≥75%)</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-red-500" /> Red: Full (0 beds)</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-slate-400" /> Grey: Closed/Unverified</span>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Saved Runs & Stack Readiness */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Saved Scenario Snapshots ({savedRuns.length})</CardTitle>
            <CardDescription>
              Stored in <strong>{runStorage === 'supabase' ? 'Supabase PostgreSQL' : 'browser localStorage'}</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {savedRuns.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
                No snapshots recorded yet. Click <strong>Save Current Run</strong> above to capture this plan.
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {savedRuns.map((run) => (
                  <div
                    key={run.id}
                    className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-xs flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold text-slate-100">{run.scenario_name}</div>
                      <div className="text-[11px] text-slate-400">
                        {formatNumber(run.total_assigned)}/{formatNumber(run.total_evac_target)} assigned · {run.avg_travel_min}m avg
                      </div>
                    </div>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {new Date(run.created_at).toLocaleTimeString()}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              System &amp; Verification Status — {placeLabel}
            </CardTitle>
            <CardDescription>
              Assigned {formatNumber(totalAssigned)} / {formatNumber(totalEvac)} · Food {formatNumber(foodReq)} meals · Water {formatNumber(waterReq)} L.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {[
              { label: 'FastAPI Backend', value: backendOnline ? 'Online (/api/health)' : 'Offline (fallback)', ok: backendOnline },
              { label: 'OR-Tools Min-Cost Flow', value: health?.ortools_available ? 'Active' : 'Fallback', ok: Boolean(health?.ortools_available) },
              { label: 'Qiskit Simulator', value: health?.qiskit_available ? `v${health.qiskit_version} (CPU)` : 'Offline', ok: Boolean(health?.qiskit_available) },
              {
                label: 'Supabase PostgreSQL',
                value: isSupabaseConfigured
                  ? health?.database?.supabase_write_configured
                    ? 'Connected (R/W)'
                    : 'Read-Only'
                  : 'Schema Ready (Local)',
                ok: Boolean(isSupabaseConfigured && health?.database?.supabase_write_configured),
              },
              { label: 'Report Download', value: 'JSON / Print Ready', ok: true },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2"
              >
                <span className="text-slate-300 font-medium">{row.label}</span>
                <Badge variant={row.ok ? 'success' : 'warning'}>{row.value}</Badge>
              </div>
            ))}
            <div className="pt-1 flex items-center gap-1.5 text-[10px] text-slate-500">
              <Download className="h-3 w-3" /> Demonstration telemetry scoped to <strong>{placeLabel}</strong> (synthetic demo data).
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
