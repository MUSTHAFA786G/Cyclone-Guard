import { AlertTriangle, Ban, CheckCircle2, RotateCcw, Waves } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { OptimizationPlan, RoadSegment, Scenario, SolverPreference } from '@/lib/types'

interface SimulationPanelProps {
  scenarios: Scenario[]
  activeScenarioId: string
  roads: RoadSegment[]
  closedRoadIds: string[]
  floodedRoadIds: string[]
  demandMultiplier: number
  riskWeight: number
  solverPref: SolverPreference
  plan: OptimizationPlan
  onApplyScenario: (scenario: Scenario) => void
  onCycleRoadStatus: (roadId: string) => void
  onResetRoads: () => void
  onDemandChange: (v: number) => void
  onRiskWeightChange: (v: number) => void
  onSolverChange: (s: SolverPreference) => void
}

export function SimulationPanel({
  scenarios,
  activeScenarioId,
  roads,
  closedRoadIds,
  floodedRoadIds,
  demandMultiplier,
  riskWeight,
  solverPref,
  plan,
  onApplyScenario,
  onCycleRoadStatus,
  onResetRoads,
  onDemandChange,
  onRiskWeightChange,
  onSolverChange,
}: SimulationPanelProps) {
  const closedSet = new Set(closedRoadIds)
  const floodedSet = new Set(floodedRoadIds)
  const criticalRoads = roads.filter((r) => r.is_bridge || r.risk_level === 'high')

  return (
    <div className="flex flex-col gap-3">
      {/* Presets */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Disaster Scenarios
          </span>
          <Button variant="ghost" size="sm" onClick={onResetRoads} className="h-6 px-2 text-[10px]">
            <RotateCcw className="h-3 w-3" /> Reset
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-1.5">
          {scenarios.map((sc) => {
            const active = sc.id === activeScenarioId
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => onApplyScenario(sc)}
                className={`cursor-pointer rounded-lg border p-2 text-left transition-colors ${
                  active
                    ? 'border-sky-500/60 bg-sky-500/10'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100">{sc.name}</span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {sc.closed_road_ids.length}C / {sc.flooded_road_ids.length}F
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] leading-snug text-slate-400">{sc.description}</p>
              </button>
            )
          })}
        </div>
      </div>

      {/* Sliders & Solver */}
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 space-y-2.5">
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="text-slate-300 font-medium">Evacuation Demand Surge</span>
            <span className="font-mono text-sky-300">{demandMultiplier.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.7}
            max={1.5}
            step={0.05}
            value={demandMultiplier}
            onChange={(e) => onDemandChange(Number(e.target.value))}
            className="w-full accent-sky-500 h-1.5 cursor-pointer"
          />
        </div>
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="text-slate-300 font-medium">Storm Risk Penalty Weight</span>
            <span className="font-mono text-amber-300">{riskWeight.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={0}
            max={2.5}
            step={0.1}
            value={riskWeight}
            onChange={(e) => onRiskWeightChange(Number(e.target.value))}
            className="w-full accent-amber-500 h-1.5 cursor-pointer"
          />
        </div>
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] text-slate-300 font-medium">Classical Solver</span>
          <select
            value={solverPref}
            onChange={(e) => onSolverChange(e.target.value as SolverPreference)}
            className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="auto">Auto (OR-Tools → NetworkX)</option>
            <option value="ortools">OR-Tools Min-Cost Flow</option>
            <option value="networkx">NetworkX Min-Cost Flow</option>
          </select>
        </div>
      </div>

      {/* Key bridges & coastal corridors */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Bridges &amp; High-Risk Roads
          </span>
          <span className="text-[10px] text-slate-500">Click to cycle status</span>
        </div>
        <div className="space-y-1 max-h-[210px] overflow-y-auto pr-1">
          {criticalRoads.map((road) => {
            const isClosed = closedSet.has(road.id)
            const isFlooded = floodedSet.has(road.id)
            return (
              <button
                key={road.id}
                type="button"
                onClick={() => onCycleRoadStatus(road.id)}
                className={`w-full cursor-pointer flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left transition-colors ${
                  isClosed
                    ? 'border-red-500/50 bg-red-950/35'
                    : isFlooded
                      ? 'border-amber-500/45 bg-amber-950/25'
                      : 'border-slate-800 bg-slate-900/50 hover:bg-slate-800/70'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-medium text-slate-200">
                    {road.name}
                    {road.is_bridge && (
                      <span className="ml-1 text-[9px] font-semibold text-sky-400">BRIDGE</span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {road.distance_km} km · {road.travel_min} min base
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
        </div>
      </div>

      {/* Live warnings */}
      {plan.warnings.length > 0 && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-950/25 p-2.5">
          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            Active Replanning Alerts ({plan.warnings.length})
          </div>
          <ul className="space-y-1 text-[10px] text-amber-200/90 max-h-24 overflow-y-auto">
            {plan.warnings.map((w, i) => (
              <li key={i}>• {w}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
