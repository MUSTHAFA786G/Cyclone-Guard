import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Atom,
  Clock,
  Flame,
  Gauge,
  Map as MapIcon,
  Package,
  Route,
  Shield,
  Users,
  Waves,
  Wind,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { PageHeader, StatCard } from '@/components/ui/stat-card'
import { EvacuationMap } from '@/components/EvacuationMap'
import type { OptimizationPlan, RegionPayload, ReliefReport } from '@/lib/types'
import { formatINR, formatNumber } from '@/lib/utils'

interface DashboardPageProps {
  region: RegionPayload
  plan: OptimizationPlan
  relief: ReliefReport
  closedRoadIds: string[]
  floodedRoadIds: string[]
  selectedRouteId: string | null
  activeScenarioName: string
  onCycleRoadStatus: (roadId: string) => void
  onSelectRoute: (routeId: string | null) => void
  onNavigate: (page: string) => void
}

const VULN_PIE_COLORS = {
  critical: '#ef4444',
  high: '#f97316',
  moderate: '#eab308',
}

export function DashboardPage({
  region,
  plan,
  relief,
  closedRoadIds,
  floodedRoadIds,
  selectedRouteId,
  activeScenarioName,
  onCycleRoadStatus,
  onSelectRoute,
  onNavigate,
}: DashboardPageProps) {
  const shelterChartData = plan.shelter_utilization.map((s) => ({
    name: s.shelter_name.split(' ')[0],
    fullName: s.shelter_name,
    occupied: s.total_occupancy,
    available: s.available_remaining,
    pct: s.utilization_pct,
  }))

  const vulnData = (['critical', 'high', 'moderate'] as const).map((level) => ({
    name: level.charAt(0).toUpperCase() + level.slice(1),
    value: region.villages
      .filter((v) => v.vulnerability === level)
      .reduce((acc, v) => acc + v.evac_target, 0),
    count: region.villages.filter((v) => v.vulnerability === level).length,
    color: VULN_PIE_COLORS[level],
  }))

  const topRoutes = plan.assignments.slice(0, 6)
  const criticalCount = region.villages.filter((v) => v.vulnerability === 'critical').length

  return (
    <div className="space-y-4">
      <PageHeader
        title="Command Overview"
        description={`Real-time evacuation readiness & relief posture for ${region.meta.name}.`}
        badge={<Badge variant="warning">{activeScenarioName}</Badge>}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => onNavigate('simulation')}>
              <Flame className="h-3.5 w-3.5 text-amber-400" /> Run Simulation
            </Button>
            <Button variant="quantum" size="sm" onClick={() => onNavigate('quantum')}>
              <Atom className="h-3.5 w-3.5" /> Quantum Lab
            </Button>
            <Button size="sm" onClick={() => onNavigate('map')}>
              <MapIcon className="h-3.5 w-3.5" /> Open Full Map
            </Button>
          </>
        }
      />

      {/* Storm Advisory Hero Strip */}
      <div className="relative overflow-hidden rounded-xl border border-amber-500/30 bg-gradient-to-r from-slate-900/95 via-slate-900/85 to-sky-950/50 p-4 backdrop-blur-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="destructive">
                <AlertTriangle className="h-2.5 w-2.5" /> {region.meta.category}
              </Badge>
              <span className="text-xs font-semibold text-amber-300">{region.meta.cyclone_name}</span>
              <span className="text-[11px] text-slate-400">· Demo Advisory</span>
            </div>
            <p className="text-xs text-slate-300 max-w-2xl">
              Approaching Mangaluru coast from the Arabian Sea (SW→NE). {criticalCount} critical sandbar/estuary zones
              prioritized for early evacuation before storm-surge onset.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
            {[
              { icon: Wind, label: 'Peak Wind', val: `${region.meta.wind_kmh} km/h`, color: 'text-sky-400' },
              { icon: Waves, label: 'Storm Surge', val: `${region.meta.storm_surge_m} m`, color: 'text-cyan-400' },
              { icon: Gauge, label: 'Pressure', val: `${region.meta.pressure_hpa} hPa`, color: 'text-violet-400' },
              { icon: Clock, label: 'Landfall ETA', val: `${region.meta.landfall_eta_hours} h`, color: 'text-red-400' },
            ].map((m) => (
              <div
                key={m.label}
                className="rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 text-center"
              >
                <m.icon className={`mx-auto h-3.5 w-3.5 ${m.color} mb-0.5`} />
                <div className="font-mono text-xs font-bold text-white">{m.val}</div>
                <div className="text-[9px] uppercase tracking-wider text-slate-400">{m.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          label="Evacuees Assigned"
          value={formatNumber(plan.total_assigned)}
          sub={`of ${formatNumber(plan.total_evac_target)} target`}
          icon={<Users className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label="Coverage Rate"
          value={`${plan.coverage_pct}%`}
          sub={plan.total_unassigned > 0 ? `${formatNumber(plan.total_unassigned)} unserved` : 'All demand routed'}
          icon={<Activity className="h-4 w-4" />}
          accent={plan.total_unassigned > 0 ? 'red' : 'emerald'}
          footer={
            <Progress
              value={plan.coverage_pct}
              indicatorClassName={plan.total_unassigned > 0 ? 'bg-red-500' : 'bg-emerald-400'}
            />
          }
        />
        <StatCard
          label="Avg Travel ETA"
          value={`${plan.avg_travel_min}m`}
          sub={`Max ${plan.max_travel_min}m · ${plan.compute_time_ms}ms solve`}
          icon={<Clock className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label="Road Disruptions"
          value={`${closedRoadIds.length}C / ${floodedRoadIds.length}F`}
          sub={`${plan.active_routes} active routes`}
          icon={<Route className="h-4 w-4" />}
          accent={closedRoadIds.length > 0 ? 'amber' : 'emerald'}
        />
        <div className="col-span-2 lg:col-span-1">
          <StatCard
            label={`${relief.duration_days}d Relief Estimate`}
            value={formatINR(relief.estimated_cost_inr)}
            sub={`${relief.active_shelters} active shelters`}
            icon={<Package className="h-4 w-4" />}
            accent="emerald"
          />
        </div>
      </div>

      {/* Main Row: Map Preview + Vulnerability Donut */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-8 overflow-hidden flex flex-col">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle>Live Coastal Evacuation Picture</CardTitle>
              <CardDescription>Click any road to simulate closures or jump to full map controls.</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('map')}>
              Expand <ArrowRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="p-3 pt-1 flex-1">
            <div className="h-[340px]">
              <EvacuationMap
                region={region}
                plan={plan}
                closedRoadIds={closedRoadIds}
                floodedRoadIds={floodedRoadIds}
                selectedRouteId={selectedRouteId}
                onCycleRoadStatus={onCycleRoadStatus}
                onSelectRoute={onSelectRoute}
                minHeight={340}
                compact
              />
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-4 flex flex-col">
          <CardHeader className="pb-2">
            <CardTitle>Demand by Risk Tier</CardTitle>
            <CardDescription>Target evacuees grouped by coastal surge vulnerability.</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between">
            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={vulnData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {vulnData.map((d) => (
                      <Cell key={d.name} fill={d.color} stroke="#0e1729" strokeWidth={2} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      background: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: 8,
                      fontSize: 12,
                      color: '#f1f5f9',
                    }}
                    formatter={(val) => [`${formatNumber(Number(val ?? 0))} evacuees`, 'Target']}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2 mt-2">
              {vulnData.map((v) => (
                <div
                  key={v.name}
                  className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-1.5 text-xs"
                >
                  <span className="flex items-center gap-2 text-slate-200">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: v.color }} />
                    {v.name} ({v.count} zones)
                  </span>
                  <span className="font-mono font-semibold text-white">{formatNumber(v.value)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row: Shelter Utilization Chart + Priority Routes & Alerts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle>Shelter Capacity vs. Assigned Load</CardTitle>
              <CardDescription>Live occupancy allocation across inland elevated shelters.</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('shelters')}>
              Manage <ArrowRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="h-[260px] pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={shelterChartData} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    background: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: 8,
                    fontSize: 12,
                    color: '#f1f5f9',
                  }}
                />
                <Bar dataKey="occupied" stackId="a" name="Assigned + Baseline" fill="#0ea5e9" radius={[0, 0, 3, 3]} />
                <Bar dataKey="available" stackId="a" name="Remaining Capacity" fill="#1e293b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="xl:col-span-5 flex flex-col">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle>Top Evacuation Allocations</CardTitle>
              <CardDescription>Highest-volume village → shelter corridors.</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('optimization')}>
              All Routes <ArrowRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-1.5 flex-1">
            {plan.warnings.length > 0 && (
              <div className="mb-2 rounded-lg border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-[11px] text-amber-200 flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>{plan.warnings.length} active replanning alert(s) under current road state.</span>
              </div>
            )}
            {topRoutes.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/55 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-100">
                    {r.village_name} → {r.shelter_name}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {r.distance_km} km · {r.travel_min} min
                    {r.uses_flooded && <span className="ml-1.5 text-amber-400">• Flooded</span>}
                  </div>
                </div>
                <Badge variant="default" className="font-mono shrink-0">
                  <Shield className="h-2.5 w-2.5" /> {formatNumber(r.evacuees)}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
