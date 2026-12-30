import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Atom,
  BellRing,
  CheckCircle2,
  Clock,
  Flame,
  Gauge,
  Home,
  Map as MapIcon,
  MapPin,
  Shield,
  ShieldAlert,
  Users,
  Waves,
  Wind,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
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
import type { ActivityEvent, OptimizationPlan, RegionPayload } from '@/lib/types'
import { formatNumber } from '@/lib/utils'

interface DashboardPageProps {
  region: RegionPayload
  plan: OptimizationPlan
  closedRoadIds: string[]
  floodedRoadIds: string[]
  capacityOverrides: Record<string, number>
  selectedRouteId: string | null
  activeScenarioName: string
  activityLog: ActivityEvent[]
  onCycleRoadStatus: (roadId: string) => void
  onSelectRoute: (routeId: string | null) => void
  onNavigate: (page: string) => void
}

const TOOLTIP_STYLE = {
  background: '#0f172a',
  border: '1px solid #334155',
  borderRadius: 8,
  fontSize: 12,
  color: '#f1f5f9',
}

export function DashboardPage({
  region,
  plan,
  closedRoadIds,
  floodedRoadIds,
  capacityOverrides,
  selectedRouteId,
  activeScenarioName,
  activityLog,
  onCycleRoadStatus,
  onSelectRoute,
  onNavigate,
}: DashboardPageProps) {
  // === Live computed KPIs (100% derived from application state) ===
  const totalPopulationAtRisk = region.villages.reduce((acc, v) => acc + v.population, 0)
  const totalEvacuated = plan.total_assigned
  const affectedVillagesCount = region.villages.length
  const criticalVillages = region.villages.filter((v) => v.vulnerability === 'critical').length
  const highVillages = region.villages.filter((v) => v.vulnerability === 'high').length

  const totalShelterCapacity = region.shelters.reduce(
    (acc, s) => acc + (capacityOverrides[s.id] ?? s.capacity),
    0,
  )
  const currentShelterOccupancy = plan.shelter_utilization.reduce(
    (acc, u) => acc + u.total_occupancy,
    0,
  )
  const remainingShelterCapacity = plan.shelter_utilization.reduce(
    (acc, u) => acc + u.available_remaining,
    0,
  )
  const availableSheltersCount = plan.shelter_utilization.filter(
    (u) => u.available_remaining > 0,
  ).length
  const totalSheltersCount = region.shelters.length

  // Dynamic emergency alerts generated directly from live storm, roads, shelters & unserved state
  const emergencyAlerts: {
    id: string
    severity: 'critical' | 'warning' | 'info'
    title: string
    detail: string
    source: string
  }[] = []

  emergencyAlerts.push({
    id: 'al-cyclone',
    severity: 'critical',
    title: `${region.meta.cyclone_name} — ${region.meta.category}`,
    detail: `Sustained winds ${region.meta.wind_kmh} km/h, storm surge ${region.meta.storm_surge_m}m. Landfall ETA ${region.meta.landfall_eta_hours}h.`,
    source: 'Weather Advisory',
  })

  for (const u of plan.unserved_villages) {
    emergencyAlerts.push({
      id: `al-unserved-${u.village_id}`,
      severity: 'critical',
      title: `Unserved demand: ${u.village_name}`,
      detail: `${formatNumber(u.unassigned)} evacuees unassigned — ${u.reason}.`,
      source: 'Routing Solver',
    })
  }

  for (const rid of closedRoadIds) {
    const road = region.roads.find((r) => r.id === rid)
    if (road) {
      emergencyAlerts.push({
        id: `al-closed-${rid}`,
        severity: 'critical',
        title: `Road closed: ${road.name}`,
        detail: `${road.is_bridge ? 'Critical bridge' : 'Corridor'} offline. Traffic rerouted inland.`,
        source: 'Road Network',
      })
    }
  }

  for (const rid of floodedRoadIds) {
    const road = region.roads.find((r) => r.id === rid)
    if (road) {
      emergencyAlerts.push({
        id: `al-flood-${rid}`,
        severity: 'warning',
        title: `Flooding reported: ${road.name}`,
        detail: `Waterlogging increases ETA penalty (~1.85× travel time).`,
        source: 'Field Sensor',
      })
    }
  }

  for (const su of plan.shelter_utilization) {
    if (su.utilization_pct >= 95) {
      emergencyAlerts.push({
        id: `al-cap-${su.shelter_id}`,
        severity: 'warning',
        title: `Shelter near capacity: ${su.shelter_name}`,
        detail: `${formatNumber(su.total_occupancy)} / ${formatNumber(su.capacity)} beds (${su.utilization_pct}% full).`,
        source: 'Shelter Hub',
      })
    }
  }

  if (emergencyAlerts.length === 1) {
    emergencyAlerts.push({
      id: 'al-all-clear',
      severity: 'info',
      title: 'All coastal evacuation corridors open',
      detail: `${plan.active_routes} active optimized routes serving ${formatNumber(plan.total_assigned)} evacuees.`,
      source: 'Operations',
    })
  }

  const activeAlertCount = emergencyAlerts.filter((a) => a.severity !== 'info').length

  // === Chart 1: Population Distribution (by village) ===
  const populationChartData = region.villages.map((v) => ({
    name: v.name.split(' ')[0],
    fullName: v.name,
    population: v.population,
    evacTarget: v.evac_target,
  }))

  // === Chart 2: Shelter Occupancy (baseline + assigned + remaining) ===
  const shelterChartData = plan.shelter_utilization.map((s) => ({
    name: s.shelter_name.split(' ')[0],
    baseline: s.baseline_occupancy,
    assigned: s.assigned_incoming,
    remaining: s.available_remaining,
  }))

  // === Chart 3: Evacuation Status Donut (Clear route vs Flooded route vs Unserved) ===
  const clearEvacuees = plan.assignments
    .filter((a) => !a.uses_flooded)
    .reduce((acc, a) => acc + a.evacuees, 0)
  const floodedEvacuees = plan.assignments
    .filter((a) => a.uses_flooded)
    .reduce((acc, a) => acc + a.evacuees, 0)
  const unservedEvacuees = plan.total_unassigned

  const statusChartData = [
    { name: 'Clear Route Assigned', value: clearEvacuees, color: '#10b981' },
    { name: 'Flooded Route Detour', value: floodedEvacuees, color: '#f59e0b' },
    { name: 'Unserved / Blocked', value: unservedEvacuees, color: '#ef4444' },
  ].filter((item) => item.value > 0)

  const occupancyPct =
    totalShelterCapacity > 0
      ? Number(((currentShelterOccupancy / totalShelterCapacity) * 100).toFixed(1))
      : 0

  return (
    <div className="space-y-4">
      <PageHeader
        title="Command Dashboard"
        description={`Live evacuation readiness & resource posture for ${region.meta.name}.`}
        badge={<Badge variant={activeAlertCount > 1 ? 'destructive' : 'warning'}>{activeScenarioName}</Badge>}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => onNavigate('simulation')}>
              <Flame className="h-3.5 w-3.5 text-amber-400" /> Simulate
            </Button>
            <Button variant="quantum" size="sm" onClick={() => onNavigate('quantum')}>
              <Atom className="h-3.5 w-3.5" /> Quantum Lab
            </Button>
            <Button size="sm" onClick={() => onNavigate('map')}>
              <MapIcon className="h-3.5 w-3.5" /> Full Map
            </Button>
          </>
        }
      />

      {/* Storm Advisory Hero Bar */}
      <div className="rounded-xl border border-amber-500/30 bg-gradient-to-r from-slate-900/95 via-slate-900/85 to-sky-950/50 p-4 backdrop-blur-sm">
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
              Tracking approach along the Mangaluru coastal belt. {criticalVillages} critical and {highVillages} high-risk
              settlements feed live demand into the {plan.solver_used} optimization engine.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
            {[
              { icon: Wind, label: 'Peak Wind', val: `${region.meta.wind_kmh} km/h`, color: 'text-sky-400' },
              { icon: Waves, label: 'Storm Surge', val: `${region.meta.storm_surge_m} m`, color: 'text-cyan-400' },
              { icon: Gauge, label: 'Pressure', val: `${region.meta.pressure_hpa} hPa`, color: 'text-violet-400' },
              { icon: Clock, label: 'Landfall ETA', val: `${region.meta.landfall_eta_hours} h`, color: 'text-red-400' },
            ].map((m) => (
              <div key={m.label} className="rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-1.5 text-center">
                <m.icon className={`mx-auto h-3.5 w-3.5 ${m.color} mb-0.5`} />
                <div className="font-mono text-xs font-bold text-white">{m.val}</div>
                <div className="text-[9px] uppercase tracking-wider text-slate-400">{m.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* All 9 Required Live KPIs (arranged cleanly across two balanced grids) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          label="Total Population at Risk"
          value={formatNumber(totalPopulationAtRisk)}
          sub={`Target evacuees: ${formatNumber(plan.total_evac_target)}`}
          icon={<Users className="h-4 w-4" />}
          accent="amber"
        />
        <StatCard
          label="Total Evacuated Population"
          value={formatNumber(totalEvacuated)}
          sub={`${plan.active_routes} active routes · ${plan.avg_travel_min}m avg`}
          icon={<CheckCircle2 className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label="Affected Villages"
          value={affectedVillagesCount}
          sub={`${criticalVillages} critical · ${highVillages} high risk`}
          icon={<MapPin className="h-4 w-4" />}
          accent="red"
        />
        <StatCard
          label="Active Cyclone Alerts"
          value={activeAlertCount}
          sub={`${closedRoadIds.length} closed · ${floodedRoadIds.length} flooded roads`}
          icon={<BellRing className="h-4 w-4" />}
          accent={activeAlertCount > 2 ? 'red' : 'amber'}
        />
        <div className="col-span-2 lg:col-span-1">
          <StatCard
            label="Evacuation Completion"
            value={`${plan.coverage_pct}%`}
            sub={plan.total_unassigned > 0 ? `${formatNumber(plan.total_unassigned)} unserved` : '100% demand assigned'}
            icon={<Activity className="h-4 w-4" />}
            accent={plan.coverage_pct < 100 ? 'amber' : 'emerald'}
            footer={
              <Progress
                value={plan.coverage_pct}
                indicatorClassName={plan.coverage_pct < 100 ? 'bg-amber-400' : 'bg-emerald-400'}
              />
            }
          />
        </div>
      </div>

      {/* Shelter Capacity Metrics Row (4 dedicated live shelter KPIs) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Available Shelters"
          value={`${availableSheltersCount} / ${totalSheltersCount}`}
          sub="Hubs with open surge beds"
          icon={<Home className="h-4 w-4" />}
          accent="emerald"
        />
        <StatCard
          label="Total Shelter Capacity"
          value={formatNumber(totalShelterCapacity)}
          sub="Inland elevated bed capacity"
          icon={<Shield className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label="Current Shelter Occupancy"
          value={formatNumber(currentShelterOccupancy)}
          sub={`${occupancyPct}% overall utilization`}
          icon={<Users className="h-4 w-4" />}
          accent={occupancyPct >= 90 ? 'red' : occupancyPct >= 75 ? 'amber' : 'cyan'}
          footer={
            <Progress
              value={occupancyPct}
              indicatorClassName={occupancyPct >= 90 ? 'bg-red-500' : occupancyPct >= 75 ? 'bg-amber-400' : 'bg-sky-400'}
            />
          }
        />
        <StatCard
          label="Remaining Shelter Capacity"
          value={formatNumber(remainingShelterCapacity)}
          sub="Unallocated reserve capacity"
          icon={<ShieldAlert className="h-4 w-4" />}
          accent="emerald"
        />
      </div>

      {/* Charts Row: Population Distribution + Evacuation Status */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle>Population Distribution by Coastal Village</CardTitle>
              <CardDescription>Total population vs. evacuation target across all {affectedVillagesCount} tracked zones.</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('villages')}>
              Manage Villages <ArrowRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={populationChartData} margin={{ top: 6, right: 12, left: -8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="population" name="Total Population" fill="#334155" radius={[3, 3, 0, 0]} />
                <Bar dataKey="evacTarget" name="Evacuation Target" fill="#38bdf8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="xl:col-span-4 flex flex-col">
          <CardHeader className="pb-2">
            <CardTitle>Evacuation Status Breakdown</CardTitle>
            <CardDescription>Live route safety status for {formatNumber(plan.total_evac_target)} target evacuees.</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between">
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={3}
                  >
                    {statusChartData.map((d) => (
                      <Cell key={d.name} fill={d.color} stroke="#0e1729" strokeWidth={2} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(val) => [`${formatNumber(Number(val ?? 0))} evacuees`, 'Count']}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1.5 mt-2">
              {statusChartData.map((s) => (
                <div
                  key={s.name}
                  className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/60 px-2.5 py-1.5 text-xs"
                >
                  <span className="flex items-center gap-2 text-slate-200">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
                    {s.name}
                  </span>
                  <span className="font-mono font-semibold text-white">{formatNumber(s.value)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Shelter Occupancy Chart + Interactive Map Preview */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle>Shelter Occupancy Chart</CardTitle>
              <CardDescription>Baseline occupancy, assigned evacuees, and remaining capacity.</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('shelters')}>
              Manage <ArrowRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={shelterChartData} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="baseline" stackId="a" name="Baseline" fill="#475569" />
                <Bar dataKey="assigned" stackId="a" name="Assigned Evacuees" fill="#0ea5e9" />
                <Bar dataKey="remaining" stackId="a" name="Remaining" fill="#1e293b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="xl:col-span-6 overflow-hidden flex flex-col">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle>Live Coastal Map Preview</CardTitle>
              <CardDescription>Click any road to toggle closure and replan in real time.</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('map')}>
              Full Map <ArrowRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="p-3 pt-1 flex-1">
            <div className="h-[285px]">
              <EvacuationMap
                region={region}
                plan={plan}
                closedRoadIds={closedRoadIds}
                floodedRoadIds={floodedRoadIds}
                selectedRouteId={selectedRouteId}
                onCycleRoadStatus={onCycleRoadStatus}
                onSelectRoute={onSelectRoute}
                minHeight={285}
                compact
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Live Feeds: Recent Emergency Alerts + Recent Optimization Activity */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-red-400" />
                Recent Emergency Alerts
              </CardTitle>
              <Badge variant={activeAlertCount > 1 ? 'destructive' : 'success'}>
                {activeAlertCount} active
              </Badge>
            </div>
            <CardDescription>Generated live from cyclone advisory, road closures, flooding &amp; shelter load.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 max-h-[290px] overflow-y-auto pr-1">
            {emergencyAlerts.map((alert) => (
              <div
                key={alert.id}
                className={`rounded-lg border p-2.5 text-xs ${
                  alert.severity === 'critical'
                    ? 'border-red-500/40 bg-red-950/25'
                    : alert.severity === 'warning'
                      ? 'border-amber-500/35 bg-amber-950/20'
                      : 'border-emerald-500/30 bg-emerald-950/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">{alert.title}</span>
                  <Badge
                    variant={
                      alert.severity === 'critical'
                        ? 'destructive'
                        : alert.severity === 'warning'
                          ? 'warning'
                          : 'success'
                    }
                  >
                    {alert.source}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-slate-300">{alert.detail}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-sky-400" />
                Recent Optimization Activity
              </CardTitle>
              <Badge variant="secondary" className="font-mono">{activityLog.length} events</Badge>
            </div>
            <CardDescription>Live audit feed of solver runs, road toggles, capacity edits &amp; Qiskit executions.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 max-h-[290px] overflow-y-auto pr-1">
            {activityLog.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">Waiting for first optimization event...</p>
            ) : (
              activityLog.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/55 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant={
                          ev.type === 'quantum'
                            ? 'quantum'
                            : ev.type === 'simulation'
                              ? 'warning'
                              : ev.type === 'snapshot'
                                ? 'success'
                                : 'default'
                        }
                        className="text-[9px] capitalize"
                      >
                        {ev.type}
                      </Badge>
                      <span className="font-medium text-slate-100 truncate">{ev.title}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400 truncate">{ev.detail}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-slate-500">
                    {new Date(ev.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
