import { AlertTriangle, Clock, Cpu, Download, Play, TrendingDown, Users, Waves } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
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
import type { OptimizationPlan, SolverPreference } from '@/lib/types'
import { formatNumber } from '@/lib/utils'

interface OptimizationPageProps {
  plan: OptimizationPlan
  demandMultiplier: number
  riskWeight: number
  solverPref: SolverPreference
  optimizing: boolean
  onDemandChange: (v: number) => void
  onRiskWeightChange: (v: number) => void
  onSolverChange: (s: SolverPreference) => void
  onRunNow: () => void
  onJumpToRoute: (routeId: string) => void
}

export function OptimizationPage({
  plan,
  demandMultiplier,
  riskWeight,
  solverPref,
  optimizing,
  onDemandChange,
  onRiskWeightChange,
  onSolverChange,
  onRunNow,
  onJumpToRoute,
}: OptimizationPageProps) {
  const etaChartData = plan.assignments.slice(0, 12).map((a) => ({
    label: `${a.village_name.split(' ')[0]}→${a.shelter_name.split(' ')[0]}`,
    eta: a.travel_min,
    evacuees: a.evacuees,
  }))

  const exportCsv = () => {
    const header = [
      'Village',
      'Shelter',
      'Evacuees',
      'Distance (km)',
      'ETA (min)',
      'Risk Score',
      'Uses Flooded Road',
      'Corridor Path',
    ]
    const rows = plan.assignments.map((a) => [
      `"${a.village_name}"`,
      `"${a.shelter_name}"`,
      a.evacuees,
      a.distance_km,
      a.travel_min,
      a.risk_score,
      a.uses_flooded ? 'Yes' : 'No',
      `"${a.route_nodes.join(' -> ')}"`,
    ])
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'cycloneguard-evacuation-plan.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Evacuation Optimization"
        description="Capacity-constrained village-to-shelter allocation using NetworkX Dijkstra shortest paths & OR-Tools Min-Cost Flow."
        badge={<Badge variant="success">{plan.solver_used}</Badge>}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export Plan CSV
            </Button>
            <Button size="sm" onClick={onRunNow} disabled={optimizing}>
              <Play className="h-3.5 w-3.5" /> {optimizing ? 'Optimizing...' : 'Optimize Evacuation'}
            </Button>
          </>
        }
      />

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

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          label="Assigned Population"
          value={formatNumber(plan.total_assigned)}
          sub={`of ${formatNumber(plan.total_evac_target)} (${plan.coverage_pct}%)`}
          icon={<Users className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label="Unassigned Population"
          value={formatNumber(plan.total_unassigned)}
          sub={plan.total_unassigned > 0 ? 'Capacity or closure limit' : 'All evacuees routed'}
          icon={<AlertTriangle className="h-4 w-4" />}
          accent={plan.total_unassigned > 0 ? 'red' : 'emerald'}
        />
        <StatCard
          label="Total Travel Cost"
          value={formatNumber(plan.total_travel_cost ?? 0)}
          sub={`Time + ${riskWeight.toFixed(1)}× risk weighted`}
          icon={<TrendingDown className="h-4 w-4" />}
          accent="amber"
        />
        <StatCard
          label="Avg / Max ETA"
          value={`${plan.avg_travel_min} min`}
          sub={`Max ${plan.max_travel_min}m · ${formatNumber(plan.total_person_km)} p·km`}
          icon={<Clock className="h-4 w-4" />}
          accent="emerald"
        />
        <div className="col-span-2 lg:col-span-1">
          <StatCard
            label="Solver Runtime"
            value={`${plan.compute_time_ms} ms`}
            sub={`Avg risk: ${plan.avg_risk_score}`}
            icon={<Cpu className="h-4 w-4" />}
            accent="violet"
          />
        </div>
      </div>

      {/* Real Optimized vs Nearest-Shelter Baseline Comparison */}
      {plan.baseline_comparison && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Optimized Allocation vs. Nearest-Shelter Baseline</CardTitle>
                <CardDescription>
                  Computed on the exact same NetworkX road graph, capacities &amp; closures — no synthetic metrics.
                </CardDescription>
              </div>
              <div className="flex gap-1.5">
                <Badge variant={plan.baseline_comparison.cost_savings_pct > 0 ? 'success' : 'secondary'}>
                  Cost delta: {plan.baseline_comparison.cost_savings_pct > 0 ? '-' : ''}
                  {Math.abs(plan.baseline_comparison.cost_savings_pct)}%
                </Badge>
                <Badge variant={plan.baseline_comparison.risk_reduction_pct > 0 ? 'success' : 'secondary'}>
                  Risk delta: {plan.baseline_comparison.risk_reduction_pct > 0 ? '-' : ''}
                  {Math.abs(plan.baseline_comparison.risk_reduction_pct)}%
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2 text-left">Metric</th>
                    <th className="py-2 text-right text-sky-300">Optimized</th>
                    <th className="py-2 text-right text-slate-400">Nearest Baseline</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono">
                  <tr>
                    <td className="py-2 font-sans text-slate-300">Assigned / Unassigned</td>
                    <td className="py-2 text-right text-white">
                      {formatNumber(plan.total_assigned)} / {formatNumber(plan.total_unassigned)}
                    </td>
                    <td className="py-2 text-right text-slate-400">
                      {formatNumber(plan.baseline_comparison.total_assigned)} / {formatNumber(plan.baseline_comparison.total_unassigned)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans text-slate-300">Total Travel Cost</td>
                    <td className="py-2 text-right text-emerald-300 font-semibold">
                      {formatNumber(plan.total_travel_cost ?? 0)}
                    </td>
                    <td className="py-2 text-right text-slate-400">
                      {formatNumber(plan.baseline_comparison.total_travel_cost)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans text-slate-300">Avg / Max ETA (min)</td>
                    <td className="py-2 text-right text-white">
                      {plan.avg_travel_min} / {plan.max_travel_min}
                    </td>
                    <td className="py-2 text-right text-slate-400">
                      {plan.baseline_comparison.avg_travel_min} / {plan.baseline_comparison.max_travel_min}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans text-slate-300">Total Person-km</td>
                    <td className="py-2 text-right text-white">{formatNumber(plan.total_person_km)}</td>
                    <td className="py-2 text-right text-slate-400">
                      {formatNumber(plan.baseline_comparison.total_person_km)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans text-slate-300">Avg Risk Score</td>
                    <td className="py-2 text-right text-emerald-300">{plan.avg_risk_score}</td>
                    <td className="py-2 text-right text-slate-400">
                      {plan.baseline_comparison.avg_risk_score}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="lg:col-span-6 h-[190px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    {
                      metric: 'Avg ETA (m)',
                      Optimized: plan.avg_travel_min,
                      Baseline: plan.baseline_comparison.avg_travel_min,
                    },
                    {
                      metric: 'Max ETA (m)',
                      Optimized: plan.max_travel_min,
                      Baseline: plan.baseline_comparison.max_travel_min,
                    },
                    {
                      metric: 'Avg Risk',
                      Optimized: plan.avg_risk_score,
                      Baseline: plan.baseline_comparison.avg_risk_score,
                    },
                  ]}
                  margin={{ top: 4, right: 8, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis dataKey="metric" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Optimized" fill="#0ea5e9" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Baseline" fill="#475569" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {plan.unserved_villages.length > 0 && (
        <div className="rounded-xl border border-red-500/45 bg-red-950/30 p-3.5 text-xs text-red-200">
          <div className="flex items-center gap-2 font-semibold mb-1">
            <AlertTriangle className="h-4 w-4 text-red-400" />
            Unserved Evacuation Demand Detected ({formatNumber(plan.total_unassigned)} evacuees)
          </div>
          <ul className="space-y-0.5 text-[11px] text-red-200/90">
            {plan.unserved_villages.map((u) => (
              <li key={u.village_id}>
                • <strong>{u.village_name}</strong>: {formatNumber(u.unassigned)} — {u.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Corridor ETA Chart */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Corridor Travel Time Distribution (Top 12 Allocations)</CardTitle>
          <CardDescription>Minutes per village-to-shelter assignment under current risk penalties and closures.</CardDescription>
        </CardHeader>
        <CardContent className="h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={etaChartData} margin={{ top: 4, right: 12, left: -12, bottom: 24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 9 }} angle={-20} textAnchor="end" interval={0} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} unit="m" />
              <Tooltip
                contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }}
              />
              <Bar dataKey="eta" name="Travel ETA (min)" fill="#38bdf8" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Allocation Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Complete Village → Shelter Allocation Manifest ({plan.assignments.length} routes)</CardTitle>
          <CardDescription>Click any route row to highlight it on the full Evacuation Map.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Origin Village</TableHead>
                <TableHead>Assigned Shelter</TableHead>
                <TableHead className="text-right">Evacuees</TableHead>
                <TableHead className="text-right">Distance</TableHead>
                <TableHead className="text-right">ETA</TableHead>
                <TableHead>Route Path</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {plan.assignments.map((a) => (
                <TableRow
                  key={a.id}
                  onClick={() => onJumpToRoute(a.id)}
                  className="cursor-pointer"
                >
                  <TableCell className="font-semibold text-slate-100">{a.village_name}</TableCell>
                  <TableCell className="text-sky-300">{a.shelter_name}</TableCell>
                  <TableCell className="text-right font-mono font-bold text-white">{formatNumber(a.evacuees)}</TableCell>
                  <TableCell className="text-right font-mono">{a.distance_km} km</TableCell>
                  <TableCell className="text-right font-mono">{a.travel_min} min</TableCell>
                  <TableCell className="max-w-[260px] truncate text-[11px] text-slate-400">
                    {a.route_nodes.join(' → ')}
                  </TableCell>
                  <TableCell>
                    {a.uses_flooded ? (
                      <Badge variant="warning">
                        <Waves className="h-2.5 w-2.5" /> Flooded
                      </Badge>
                    ) : (
                      <Badge variant="success">Clear</Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
