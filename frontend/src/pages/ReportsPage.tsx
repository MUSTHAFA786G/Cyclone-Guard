import { Database, Download, FileJson, Printer, ShieldCheck } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/stat-card'
import { runClientFallbackOptimize } from '@/lib/fallbackData'
import type {
  HealthStatus,
  OptimizationPlan,
  RegionPayload,
  ReliefReport,
  SavedRunRecord,
} from '@/lib/types'
import { formatINR, formatNumber } from '@/lib/utils'

interface ReportsPageProps {
  region: RegionPayload
  plan: OptimizationPlan
  relief: ReliefReport
  health: HealthStatus | null
  backendOnline: boolean
  isSupabaseConfigured: boolean
  savedRuns: SavedRunRecord[]
  runStorage: 'supabase' | 'local'
  onSaveSnapshot: () => void
}

export function ReportsPage({
  region,
  plan,
  relief,
  health,
  backendOnline,
  isSupabaseConfigured,
  savedRuns,
  runStorage,
  onSaveSnapshot,
}: ReportsPageProps) {
  // Deterministic scenario comparison across all 4 presets
  const scenarioComparison = region.scenarios.map((sc) => {
    const p = runClientFallbackOptimize(
      region,
      sc.closed_road_ids,
      sc.flooded_road_ids,
      sc.demand_multiplier,
      1.0,
    )
    return {
      name: sc.name.split(' ')[0] + (sc.name.includes('Bridge') ? ' Br.' : ''),
      avgEta: p.avg_travel_min,
      maxEta: p.max_travel_min,
      assigned: p.total_assigned,
    }
  })

  const shelterUtilData = plan.shelter_utilization.map((s) => ({
    name: s.shelter_name.split(' ')[0],
    utilization: s.utilization_pct,
  }))

  const exportJson = () => {
    const report = {
      generated_at: new Date().toISOString(),
      region: region.meta.name,
      cyclone: region.meta.cyclone_name,
      plan_summary: {
        solver: plan.solver_used,
        assigned: plan.total_assigned,
        target: plan.total_evac_target,
        coverage_pct: plan.coverage_pct,
        avg_travel_min: plan.avg_travel_min,
        max_travel_min: plan.max_travel_min,
        closed_roads: plan.closed_road_ids,
        flooded_roads: plan.flooded_road_ids,
      },
      relief_summary: relief,
      assignments: plan.assignments.map((a) => ({
        village: a.village_name,
        shelter: a.shelter_name,
        evacuees: a.evacuees,
        distance_km: a.distance_km,
        travel_min: a.travel_min,
      })),
    }
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'cycloneguard-report.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports & Analytics"
        description="Scenario impact comparison, shelter utilization analytics, saved run logs, and exportable incident brief."
        badge={<Badge variant="default">{runStorage === 'supabase' ? 'Supabase Cloud' : 'Local History'}</Badge>}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={onSaveSnapshot}>
              <Database className="h-3.5 w-3.5" /> Save Current Run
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

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Scenario ETA Impact Comparison</CardTitle>
            <CardDescription>Average vs worst-case evacuation travel times across preset disruptions.</CardDescription>
          </CardHeader>
          <CardContent className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scenarioComparison} margin={{ top: 4, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} unit="m" />
                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="avgEta" name="Avg ETA (min)" fill="#0ea5e9" radius={[3, 3, 0, 0]} />
                <Bar dataKey="maxEta" name="Max ETA (min)" fill="#f97316" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Shelter Utilization (%) — Current Plan</CardTitle>
            <CardDescription>Highlights capacity pressure points exceeding 75% / 95% thresholds.</CardDescription>
          </CardHeader>
          <CardContent className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={shelterUtilData} margin={{ top: 4, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }} />
                <Bar dataKey="utilization" name="Utilization %" radius={[3, 3, 0, 0]}>
                  {shelterUtilData.map((d) => (
                    <Cell
                      key={d.name}
                      fill={d.utilization >= 95 ? '#ef4444' : d.utilization >= 75 ? '#f59e0b' : '#10b981'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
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
                        {formatNumber(run.total_assigned)}/{formatNumber(run.total_evac_target)} assigned · {run.avg_travel_min}m avg · {run.closed_road_ids.length} closed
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
              System &amp; Verification Status
            </CardTitle>
            <CardDescription>Live integration states and procurement snapshot ({formatINR(relief.estimated_cost_inr)}).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {[
              { label: 'FastAPI Backend', value: backendOnline ? 'Online (/api/health)' : 'Offline (fallback)', ok: backendOnline },
              { label: 'OR-Tools Min-Cost Flow', value: health?.ortools_available ? 'Active' : 'Fallback', ok: Boolean(health?.ortools_available) },
              { label: 'Qiskit Simulator', value: health?.qiskit_available ? `v${health.qiskit_version} (CPU)` : 'Offline', ok: Boolean(health?.qiskit_available) },
              { label: 'Supabase PostgreSQL', value: isSupabaseConfigured ? 'Connected' : 'Schema Ready (Local)', ok: isSupabaseConfigured },
              { label: 'Report Download', value: 'JSON / CSV / Print Ready', ok: true },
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
              <Download className="h-3 w-3" /> All demo telemetry is synthetic Mangaluru coastal planning data.
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
