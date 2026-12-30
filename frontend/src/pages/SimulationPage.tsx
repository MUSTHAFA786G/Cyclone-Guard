import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  Play,
  RotateCcw,
  Search,
  ShieldOff,
  TrendingUp,
  Waves,
} from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { PageHeader, StatCard } from '@/components/ui/stat-card'
import { EvacuationMap } from '@/components/EvacuationMap'
import type { OptimizationPlan, RegionPayload, Scenario, Vulnerability } from '@/lib/types'
import { formatNumber } from '@/lib/utils'

interface SimulationPageProps {
  region: RegionPayload
  plan: OptimizationPlan
  previousPlan: OptimizationPlan | null
  activeScenarioId: string
  closedRoadIds: string[]
  floodedRoadIds: string[]
  unavailableShelterIds: string[]
  capacityOverrides: Record<string, number>
  selectedRouteId: string | null
  demandMultiplier: number
  optimizing: boolean
  onApplyScenario: (sc: Scenario) => void
  onCycleRoadStatus: (roadId: string) => void
  onResetAll: () => void
  onSelectRoute: (routeId: string | null) => void
  onRunSimulation: (config: {
    closedRoadIds: string[]
    floodedRoadIds: string[]
    unavailableShelterIds: string[]
    capacityOverrides: Record<string, number>
    demandMultiplier: number
    villageRiskChanges: { id: string; vulnerability: Vulnerability; evac_target: number }[]
    label: string
  }) => void
}

const NEXT_RISK: Record<Vulnerability, Vulnerability> = {
  moderate: 'high',
  high: 'critical',
  critical: 'critical',
}

export function SimulationPage({
  region,
  plan,
  previousPlan,
  activeScenarioId,
  closedRoadIds,
  floodedRoadIds,
  unavailableShelterIds,
  capacityOverrides,
  selectedRouteId,
  demandMultiplier,
  optimizing,
  onApplyScenario,
  onCycleRoadStatus,
  onResetAll,
  onSelectRoute,
  onRunSimulation,
}: SimulationPageProps) {
  const [roadFilter, setRoadFilter] = useState<'all' | 'bridges' | 'disrupted'>('all')
  const [search, setSearch] = useState('')

  // Staged controls for explicit "Run Simulation" workflow
  const [selRoadId, setSelRoadId] = useState(region.roads[0]?.id ?? 'r-netravati-bridge')
  const [selShelterId, setSelShelterId] = useState(region.shelters[0]?.id ?? 's-kankanady')
  const [selShelterCap, setSelShelterCap] = useState<number>(
    capacityOverrides[region.shelters[0]?.id ?? 's-kankanady'] ??
      region.shelters[0]?.capacity ??
      1250,
  )
  const [selVillageId, setSelVillageId] = useState(region.villages[0]?.id ?? 'v-bengre')
  const [stagedClosedRoads, setStagedClosedRoads] = useState<string[]>(closedRoadIds)
  const [stagedUnavailable, setStagedUnavailable] = useState<string[]>(unavailableShelterIds)
  const [stagedCaps, setStagedCaps] = useState<Record<string, number>>(capacityOverrides)
  const [stagedDemand, setStagedDemand] = useState<number>(demandMultiplier)
  const [stagedRiskBumps, setStagedRiskBumps] = useState<
    Record<string, { vulnerability: Vulnerability; evac_target: number }>
  >({})

  // Sync shelter capacity input when user changes dropdown selection
  const handleSelectShelter = (sid: string) => {
    setSelShelterId(sid)
    const s = region.shelters.find((item) => item.id === sid)
    setSelShelterCap(stagedCaps[sid] ?? capacityOverrides[sid] ?? s?.capacity ?? 1000)
  }

  const stageCloseRoad = () => {
    setStagedClosedRoads((prev) =>
      prev.includes(selRoadId) ? prev.filter((id) => id !== selRoadId) : [...prev, selRoadId],
    )
  }

  const stageToggleShelterUnavailable = () => {
    setStagedUnavailable((prev) =>
      prev.includes(selShelterId)
        ? prev.filter((id) => id !== selShelterId)
        : [...prev, selShelterId],
    )
  }

  const stageShelterCapacity = () => {
    setStagedCaps((prev) => ({ ...prev, [selShelterId]: Math.max(0, Number(selShelterCap) || 0) }))
  }

  const stageEscalateVillage = () => {
    const v = region.villages.find((item) => item.id === selVillageId)
    if (!v) return
    const cur = stagedRiskBumps[selVillageId] ?? {
      vulnerability: v.vulnerability,
      evac_target: v.evac_target,
    }
    const nextVuln = NEXT_RISK[cur.vulnerability]
    const bumpedTarget = Math.min(v.population, Math.round(cur.evac_target * 1.2))
    setStagedRiskBumps((prev) => ({
      ...prev,
      [selVillageId]: { vulnerability: nextVuln, evac_target: bumpedTarget },
    }))
  }

  const handleRun = () => {
    const mergedClosed = [...new Set([...stagedClosedRoads])]
    const mergedFlooded = floodedRoadIds.filter((id) => !mergedClosed.includes(id))
    const mergedCaps = { ...capacityOverrides, ...stagedCaps }
    for (const sid of stagedUnavailable) {
      mergedCaps[sid] = 0
    }
    const riskChanges = Object.entries(stagedRiskBumps).map(([id, data]) => ({
      id,
      ...data,
    }))
    onRunSimulation({
      closedRoadIds: mergedClosed,
      floodedRoadIds: mergedFlooded,
      unavailableShelterIds: stagedUnavailable,
      capacityOverrides: mergedCaps,
      demandMultiplier: stagedDemand,
      villageRiskChanges: riskChanges,
      label: `Sim (${mergedClosed.length}C, ${stagedUnavailable.length}S off, ${riskChanges.length} risk+)`,
    })
  }

  const handleFullReset = () => {
    setStagedClosedRoads([])
    setStagedUnavailable([])
    setStagedCaps({})
    setStagedRiskBumps({})
    setStagedDemand(1.0)
    onResetAll()
  }

  const closedSet = new Set(closedRoadIds)
  const floodedSet = new Set(floodedRoadIds)

  const beforeRef = previousPlan ?? plan
  const etaDelta = Number((plan.avg_travel_min - beforeRef.avg_travel_min).toFixed(1))
  const unservedDelta = plan.total_unassigned - beforeRef.total_unassigned
  const costDelta = Math.round((plan.total_travel_cost ?? 0) - (beforeRef.total_travel_cost ?? 0))

  // Compute village reassignment diffs vs previous scenario
  const reassignmentDiffs = useMemo(() => {
    if (!previousPlan) return []
    const groupByVillage = (p: OptimizationPlan) => {
      const m = new Map<string, { name: string; label: string }>()
      for (const a of p.assignments) {
        const cur = m.get(a.village_id)
        const part = `${a.shelter_name} (${formatNumber(a.evacuees)})`
        m.set(a.village_id, {
          name: a.village_name,
          label: cur ? `${cur.label}, ${part}` : part,
        })
      }
      return m
    }
    const oldMap = groupByVillage(previousPlan)
    const newMap = groupByVillage(plan)
    const ids = new Set([...oldMap.keys(), ...newMap.keys()])
    const diffs: { id: string; village: string; before: string; after: string }[] = []
    for (const id of ids) {
      const b = oldMap.get(id)?.label ?? 'Unassigned'
      const a = newMap.get(id)?.label ?? 'Unassigned'
      if (b !== a) {
        diffs.push({
          id,
          village: newMap.get(id)?.name ?? oldMap.get(id)?.name ?? id,
          before: b,
          after: a,
        })
      }
    }
    return diffs
  }, [previousPlan, plan])

  const filteredRoads = region.roads.filter((r) => {
    if (roadFilter === 'bridges' && !r.is_bridge) return false
    if (roadFilter === 'disrupted' && !closedSet.has(r.id) && !floodedSet.has(r.id)) return false
    if (search.trim() && !r.name.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  return (
    <div className="space-y-4">
      <PageHeader
        title="Disaster Simulation & Before/After Analysis"
        description="Stage road closures, shelter outages, village risk escalations & capacity changes, then run full replanning."
        badge={
          <Badge variant={closedRoadIds.length > 0 || unavailableShelterIds.length > 0 ? 'destructive' : 'success'}>
            {closedRoadIds.length} Roads Closed · {unavailableShelterIds.length} Shelters Off
          </Badge>
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleFullReset}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset All
            </Button>
            <Button size="sm" onClick={handleRun} disabled={optimizing}>
              <Play className="h-3.5 w-3.5" /> {optimizing ? 'Simulating...' : 'Run Simulation'}
            </Button>
          </>
        }
      />

      {/* Interactive 4-Control Disruption Staging Panel */}
      <Card className="border-amber-500/30">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Interactive Disruption Controls</CardTitle>
              <CardDescription>
                Configure disruptions below, then click <strong>Run Simulation</strong> to compare Before vs. After.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {stagedClosedRoads.length > 0 && (
                <Badge variant="destructive">{stagedClosedRoads.length} road(s) staged closed</Badge>
              )}
              {stagedUnavailable.length > 0 && (
                <Badge variant="warning">{stagedUnavailable.length} shelter(s) staged off</Badge>
              )}
              {Object.keys(stagedRiskBumps).length > 0 && (
                <Badge variant="destructive">{Object.keys(stagedRiskBumps).length} risk escalated</Badge>
              )}
              {Object.keys(stagedCaps).length > 0 && (
                <Badge variant="default">{Object.keys(stagedCaps).length} cap change(s)</Badge>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {/* 1. Close a selected road */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
            <label className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
              <Ban className="h-3.5 w-3.5 text-red-400" /> 1. Close / Reopen Road
            </label>
            <select
              value={selRoadId}
              onChange={(e) => setSelRoadId(e.target.value)}
              className="w-full h-8 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-100"
            >
              {region.roads.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} {stagedClosedRoads.includes(r.id) ? '(Closed)' : ''}
                </option>
              ))}
            </select>
            <Button
              variant={stagedClosedRoads.includes(selRoadId) ? 'outline' : 'destructive'}
              size="sm"
              className="w-full"
              onClick={stageCloseRoad}
            >
              {stagedClosedRoads.includes(selRoadId) ? 'Stage Reopen Road' : 'Stage Close Road'}
            </Button>
          </div>

          {/* 2. Mark a shelter unavailable */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
            <label className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
              <ShieldOff className="h-3.5 w-3.5 text-amber-400" /> 2. Mark Shelter Unavailable
            </label>
            <select
              value={selShelterId}
              onChange={(e) => handleSelectShelter(e.target.value)}
              className="w-full h-8 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-100"
            >
              {region.shelters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {stagedUnavailable.includes(s.id) ? '(Unavailable)' : ''}
                </option>
              ))}
            </select>
            <Button
              variant={stagedUnavailable.includes(selShelterId) ? 'outline' : 'secondary'}
              size="sm"
              className="w-full"
              onClick={stageToggleShelterUnavailable}
            >
              {stagedUnavailable.includes(selShelterId) ? 'Restore Shelter' : 'Mark Unavailable'}
            </Button>
          </div>

          {/* 3. Change shelter capacity */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
            <label className="text-[11px] font-semibold text-slate-200">
              3. Change Shelter Capacity
            </label>
            <div className="flex gap-1.5">
              <Input
                type="number"
                min={0}
                max={3000}
                step={50}
                value={selShelterCap}
                onChange={(e) => setSelShelterCap(Math.max(0, Number(e.target.value) || 0))}
                className="font-mono h-8"
              />
              <Button variant="outline" size="sm" onClick={stageShelterCapacity}>
                Apply
              </Button>
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              Target: {region.shelters.find((s) => s.id === selShelterId)?.name}
            </div>
          </div>

          {/* 4. Increase village risk */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
            <label className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-orange-400" /> 4. Increase Village Risk
            </label>
            <select
              value={selVillageId}
              onChange={(e) => setSelVillageId(e.target.value)}
              className="w-full h-8 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-100"
            >
              {region.villages.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({stagedRiskBumps[v.id]?.vulnerability ?? v.vulnerability})
                </option>
              ))}
            </select>
            <Button variant="outline" size="sm" className="w-full" onClick={stageEscalateVillage}>
              Escalate Risk (+20% Demand)
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Quick Preset Scenarios */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
        {region.scenarios.map((sc) => {
          const active = sc.id === activeScenarioId
          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => {
                setStagedClosedRoads(sc.closed_road_ids)
                setStagedDemand(sc.demand_multiplier)
                onApplyScenario(sc)
              }}
              className={`cursor-pointer rounded-xl border p-3 text-left transition-all ${
                active
                  ? 'border-sky-500/70 bg-sky-500/12'
                  : 'border-slate-800 bg-slate-900/70 hover:border-slate-700 hover:bg-slate-800/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <span className="text-xs font-bold text-white">{sc.name}</span>
                <Badge variant={active ? 'default' : 'secondary'} className="font-mono text-[9px]">
                  {sc.closed_road_ids.length}C / {sc.flooded_road_ids.length}F
                </Badge>
              </div>
              <p className="text-[10px] leading-snug text-slate-400">{sc.description}</p>
            </button>
          )
        })}
      </div>

      {/* Before-and-After Delta KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Avg ETA Delta"
          value={`${plan.avg_travel_min} min`}
          sub={`${etaDelta > 0 ? '+' : ''}${etaDelta}m vs previous (${beforeRef.avg_travel_min}m)`}
          icon={<TrendingUp className="h-4 w-4" />}
          accent={etaDelta > 1 ? 'red' : etaDelta > 0 ? 'amber' : 'emerald'}
        />
        <StatCard
          label="Unserved Change"
          value={formatNumber(plan.total_unassigned)}
          sub={`${unservedDelta > 0 ? '+' : ''}${formatNumber(unservedDelta)} vs previous (${formatNumber(beforeRef.total_unassigned)})`}
          icon={<AlertTriangle className="h-4 w-4" />}
          accent={plan.total_unassigned > 0 ? 'red' : 'emerald'}
        />
        <StatCard
          label="Travel Cost Delta"
          value={formatNumber(plan.total_travel_cost ?? 0)}
          sub={`${costDelta > 0 ? '+' : ''}${formatNumber(costDelta)} vs previous`}
          icon={<Waves className="h-4 w-4" />}
          accent={costDelta > 0 ? 'amber' : 'emerald'}
        />
        <Card className="p-3 flex flex-col justify-center">
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className="font-medium text-slate-300">Staged Demand Surge</span>
            <span className="font-mono text-sky-300 font-bold">{stagedDemand.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.7}
            max={1.5}
            step={0.05}
            value={stagedDemand}
            onChange={(e) => setStagedDemand(Number(e.target.value))}
            className="w-full accent-sky-500 cursor-pointer"
          />
        </Card>
      </div>

      {/* Before-vs-After Comparison Chart & Village Reassignments */}
      {previousPlan && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <Card className="xl:col-span-6">
            <CardHeader className="pb-2">
              <CardTitle>Before vs. After Simulation Metrics</CardTitle>
              <CardDescription>Direct comparison against the previous scenario snapshot.</CardDescription>
            </CardHeader>
            <CardContent className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { metric: 'Avg ETA (m)', Before: previousPlan.avg_travel_min, After: plan.avg_travel_min },
                    { metric: 'Max ETA (m)', Before: previousPlan.max_travel_min, After: plan.max_travel_min },
                    { metric: 'Avg Risk', Before: previousPlan.avg_risk_score, After: plan.avg_risk_score },
                  ]}
                  margin={{ top: 4, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis dataKey="metric" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Before" fill="#475569" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="After" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="xl:col-span-6">
            <CardHeader className="pb-2">
              <CardTitle>Village Reassignments ({reassignmentDiffs.length} changed)</CardTitle>
              <CardDescription>Shows every settlement whose shelter allocation changed after replanning.</CardDescription>
            </CardHeader>
            <CardContent className="max-h-[220px] overflow-y-auto space-y-2 pr-1">
              {reassignmentDiffs.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  No shelter reassignments occurred compared to the previous scenario.
                </p>
              ) : (
                reassignmentDiffs.map((diff) => (
                  <div
                    key={diff.id}
                    className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-xs space-y-1"
                  >
                    <div className="font-semibold text-white">{diff.village}</div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-slate-400 line-through">{diff.before}</span>
                      <ArrowRight className="h-3 w-3 text-amber-400 shrink-0" />
                      <span className="text-sky-300 font-medium">{diff.after}</span>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Map + Interactive Road Matrix */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7 min-h-[460px]">
          <EvacuationMap
            region={region}
            plan={plan}
            closedRoadIds={closedRoadIds}
            floodedRoadIds={floodedRoadIds}
            selectedRouteId={selectedRouteId}
            onCycleRoadStatus={onCycleRoadStatus}
            onSelectRoute={onSelectRoute}
            minHeight={480}
          />
        </div>

        <Card className="xl:col-span-5 flex flex-col max-h-[505px]">
          <CardHeader className="pb-2">
            <CardTitle>Road &amp; Bridge Control Matrix</CardTitle>
            <CardDescription>Click any segment to immediately toggle Open → Flooded → Closed.</CardDescription>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <div className="relative flex-1 min-w-[140px]">
                <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter roads..." className="pl-8" />
              </div>
              <div className="flex gap-0.5 rounded-lg border border-slate-800 bg-slate-950 p-0.5">
                {(['all', 'bridges', 'disrupted'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setRoadFilter(f)}
                    className={`cursor-pointer rounded px-2 py-1 text-[10px] font-medium capitalize ${
                      roadFilter === f ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex-1 overflow-y-auto space-y-1.5 pr-2">
            {filteredRoads.map((road) => {
              const isClosed = closedSet.has(road.id)
              const isFlooded = floodedSet.has(road.id)
              return (
                <button
                  key={road.id}
                  type="button"
                  onClick={() => onCycleRoadStatus(road.id)}
                  className={`w-full cursor-pointer flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                    isClosed
                      ? 'border-red-500/50 bg-red-950/35'
                      : isFlooded
                        ? 'border-amber-500/45 bg-amber-950/25'
                        : 'border-slate-800 bg-slate-950/50 hover:bg-slate-900'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-100">
                      {road.name}
                      {road.is_bridge && (
                        <span className="ml-1.5 text-[9px] font-semibold text-sky-400">BRIDGE</span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {road.distance_km} km · {road.travel_min} min base · {road.risk_level} risk
                    </div>
                  </div>
                  {isClosed ? (
                    <Badge variant="destructive" className="shrink-0">
                      <Ban className="h-2.5 w-2.5" /> Closed
                    </Badge>
                  ) : isFlooded ? (
                    <Badge variant="warning" className="shrink-0">
                      <Waves className="h-2.5 w-2.5" /> Flooded
                    </Badge>
                  ) : (
                    <Badge variant="success" className="shrink-0">
                      <CheckCircle2 className="h-2.5 w-2.5" /> Open
                    </Badge>
                  )}
                </button>
              )
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
