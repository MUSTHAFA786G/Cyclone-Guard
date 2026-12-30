import { useState } from 'react'
import { AlertTriangle, Ban, CheckCircle2, RotateCcw, Search, TrendingUp, Waves } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { PageHeader, StatCard } from '@/components/ui/stat-card'
import { EvacuationMap } from '@/components/EvacuationMap'
import type { OptimizationPlan, RegionPayload, Scenario } from '@/lib/types'
import { formatNumber } from '@/lib/utils'

interface SimulationPageProps {
  region: RegionPayload
  plan: OptimizationPlan
  baselinePlan: OptimizationPlan
  activeScenarioId: string
  closedRoadIds: string[]
  floodedRoadIds: string[]
  selectedRouteId: string | null
  demandMultiplier: number
  onApplyScenario: (sc: Scenario) => void
  onCycleRoadStatus: (roadId: string) => void
  onResetRoads: () => void
  onSelectRoute: (routeId: string | null) => void
  onDemandChange: (v: number) => void
}

export function SimulationPage({
  region,
  plan,
  baselinePlan,
  activeScenarioId,
  closedRoadIds,
  floodedRoadIds,
  selectedRouteId,
  demandMultiplier,
  onApplyScenario,
  onCycleRoadStatus,
  onResetRoads,
  onSelectRoute,
  onDemandChange,
}: SimulationPageProps) {
  const [roadFilter, setRoadFilter] = useState<'all' | 'bridges' | 'disrupted'>('all')
  const [search, setSearch] = useState('')

  const closedSet = new Set(closedRoadIds)
  const floodedSet = new Set(floodedRoadIds)

  const etaDelta = Number((plan.avg_travel_min - baselinePlan.avg_travel_min).toFixed(1))
  const distDelta = Math.round(plan.total_person_km - baselinePlan.total_person_km)

  const filteredRoads = region.roads.filter((r) => {
    if (roadFilter === 'bridges' && !r.is_bridge) return false
    if (roadFilter === 'disrupted' && !closedSet.has(r.id) && !floodedSet.has(r.id)) return false
    if (search.trim() && !r.name.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  return (
    <div className="space-y-4">
      <PageHeader
        title="Disaster Simulation & Dynamic Replanning"
        description="Close bridges, flood coastal corridors, or surge evacuation demand to stress-test Mangaluru's network."
        badge={
          closedRoadIds.length > 0 || floodedRoadIds.length > 0 ? (
            <Badge variant="destructive">
              {closedRoadIds.length} Closed · {floodedRoadIds.length} Flooded
            </Badge>
          ) : (
            <Badge variant="success">Baseline All Open</Badge>
          )
        }
        actions={
          <Button variant="outline" size="sm" onClick={onResetRoads}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset Baseline
          </Button>
        }
      />

      {/* Preset Scenario Cards */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
        {region.scenarios.map((sc) => {
          const active = sc.id === activeScenarioId
          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => onApplyScenario(sc)}
              className={`cursor-pointer rounded-xl border p-3.5 text-left transition-all ${
                active
                  ? 'border-sky-500/70 bg-sky-500/12 shadow-lg shadow-sky-500/10'
                  : 'border-slate-800 bg-slate-900/70 hover:border-slate-700 hover:bg-slate-800/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-bold text-white">{sc.name}</span>
                <Badge variant={active ? 'default' : 'secondary'} className="font-mono text-[9px]">
                  {sc.closed_road_ids.length}C / {sc.flooded_road_ids.length}F
                </Badge>
              </div>
              <p className="text-[11px] leading-snug text-slate-400">{sc.description}</p>
            </button>
          )
        })}
      </div>

      {/* Impact vs Baseline KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Avg ETA vs Baseline"
          value={`${plan.avg_travel_min} min`}
          sub={`${etaDelta > 0 ? '+' : ''}${etaDelta} min vs open baseline`}
          icon={<TrendingUp className="h-4 w-4" />}
          accent={etaDelta > 2 ? 'red' : etaDelta > 0 ? 'amber' : 'emerald'}
        />
        <StatCard
          label="Unserved Evacuees"
          value={formatNumber(plan.total_unassigned)}
          sub={plan.total_unassigned > 0 ? 'Isolated or over-capacity' : 'Zero unserved demand'}
          icon={<AlertTriangle className="h-4 w-4" />}
          accent={plan.total_unassigned > 0 ? 'red' : 'emerald'}
        />
        <StatCard
          label="Extra Person-km"
          value={`${distDelta >= 0 ? '+' : ''}${formatNumber(distDelta)}`}
          sub={`Total ${formatNumber(plan.total_person_km)} p·km`}
          icon={<Waves className="h-4 w-4" />}
          accent={distDelta > 5000 ? 'amber' : 'cyan'}
        />
        <Card className="p-3 flex flex-col justify-center">
          <div className="flex justify-between text-[11px] mb-1.5">
            <span className="font-medium text-slate-300">Demand Surge</span>
            <span className="font-mono text-sky-300 font-bold">{demandMultiplier.toFixed(2)}×</span>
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
        </Card>
      </div>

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
            <CardDescription>Click any segment below (or on the map) to cycle Open → Flooded → Closed.</CardDescription>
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
