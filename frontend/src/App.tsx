import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Atom,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  Database,
  Map as MapIcon,
  Navigation,
  Package,
  RefreshCw,
  Route,
  Shield,
  Users,
  Wind,
  Waves,
  Gauge,
} from 'lucide-react'
import { EvacuationMap } from '@/components/EvacuationMap'
import { SimulationPanel } from '@/components/SimulationPanel'
import { ReliefPanel } from '@/components/ReliefPanel'
import { QuantumPanel } from '@/components/QuantumPanel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  fetchHealth,
  fetchOptimize,
  fetchQuantumDemo,
  fetchRegion,
  fetchRelief,
} from '@/lib/api'
import {
  FALLBACK_REGION,
  runClientFallbackOptimize,
  runClientFallbackRelief,
} from '@/lib/fallbackData'
import {
  fetchRecentRuns,
  isSupabaseConfigured,
  saveSnapshotRun,
} from '@/lib/supabase'
import type {
  HealthStatus,
  OptimizationPlan,
  QuantumResult,
  RegionPayload,
  ReliefReport,
  SavedRunRecord,
  Scenario,
  SolverPreference,
} from '@/lib/types'
import { formatINR, formatNumber } from '@/lib/utils'

type MainTab = 'map' | 'relief' | 'quantum' | 'data'

export function App() {
  const [region, setRegion] = useState<RegionPayload>(FALLBACK_REGION)
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [backendOnline, setBackendOnline] = useState(false)

  const [activeTab, setActiveTab] = useState<MainTab>('map')
  const [drawerTab, setDrawerTab] = useState<'routes' | 'shelters' | 'simulate'>('routes')

  const [activeScenarioId, setActiveScenarioId] = useState('baseline')
  const [closedRoadIds, setClosedRoadIds] = useState<string[]>([])
  const [floodedRoadIds, setFloodedRoadIds] = useState<string[]>([])
  const [demandMultiplier, setDemandMultiplier] = useState(1.0)
  const [riskWeight, setRiskWeight] = useState(1.0)
  const [solverPref, setSolverPref] = useState<SolverPreference>('auto')

  const [durationDays, setDurationDays] = useState(3)
  const [bufferPct, setBufferPct] = useState(15)

  const [plan, setPlan] = useState<OptimizationPlan>(() =>
    runClientFallbackOptimize(FALLBACK_REGION, [], [], 1.0, 1.0),
  )
  const [relief, setRelief] = useState<ReliefReport>(() =>
    runClientFallbackRelief(
      runClientFallbackOptimize(FALLBACK_REGION, [], [], 1.0, 1.0),
      3,
      15,
    ),
  )
  const [optimizing, setOptimizing] = useState(false)
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)

  const [quantumResult, setQuantumResult] = useState<QuantumResult | null>(null)
  const [quantumLoading, setQuantumLoading] = useState(false)
  const [quantumError, setQuantumError] = useState<string | null>(null)

  const [savedRuns, setSavedRuns] = useState<SavedRunRecord[]>([])
  const [runStorage, setRunStorage] = useState<'supabase' | 'local'>(
    isSupabaseConfigured ? 'supabase' : 'local',
  )
  const [saveToast, setSaveToast] = useState<string | null>(null)

  // Load backend health + region + saved runs on mount
  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const [h, r] = await Promise.all([fetchHealth(), fetchRegion()])
        if (!active) return
        setHealth(h)
        setRegion(r)
        setBackendOnline(true)
      } catch {
        if (!active) return
        setBackendOnline(false)
      }

      const history = await fetchRecentRuns()
      if (!active) return
      setRunStorage(history.storage)
      setSavedRuns(history.runs)
    })()
    return () => {
      active = false
    }
  }, [])

  // Re-run optimization & relief whenever scenario inputs change
  const recompute = useCallback(async () => {
    setOptimizing(true)
    const params = {
      closed_road_ids: closedRoadIds,
      flooded_road_ids: floodedRoadIds,
      demand_multiplier: demandMultiplier,
      prefer_solver: solverPref,
      risk_weight: riskWeight,
    }
    try {
      const [optRes, relRes] = await Promise.all([
        fetchOptimize(params),
        fetchRelief({ ...params, duration_days: durationDays, buffer_pct: bufferPct }),
      ])
      setPlan(optRes)
      setRelief(relRes.relief)
      setBackendOnline(true)
    } catch {
      const fallbackPlan = runClientFallbackOptimize(
        region,
        closedRoadIds,
        floodedRoadIds,
        demandMultiplier,
        riskWeight,
      )
      setPlan(fallbackPlan)
      setRelief(runClientFallbackRelief(fallbackPlan, durationDays, bufferPct))
      setBackendOnline(false)
    } finally {
      setOptimizing(false)
    }
  }, [closedRoadIds, floodedRoadIds, demandMultiplier, solverPref, riskWeight, durationDays, bufferPct, region])

  useEffect(() => {
    const timer = setTimeout(() => {
      void recompute()
    }, 90)
    return () => clearTimeout(timer)
  }, [recompute])

  const handleCycleRoadStatus = useCallback(
    (roadId: string) => {
      setActiveScenarioId('custom')
      const isClosed = closedRoadIds.includes(roadId)
      const isFlooded = floodedRoadIds.includes(roadId)
      if (isClosed) {
        // Closed -> Open
        setClosedRoadIds((prev) => prev.filter((id) => id !== roadId))
      } else if (isFlooded) {
        // Flooded -> Closed
        setFloodedRoadIds((prev) => prev.filter((id) => id !== roadId))
        setClosedRoadIds((prev) => [...prev, roadId])
      } else {
        // Open -> Flooded
        setFloodedRoadIds((prev) => [...prev, roadId])
      }
    },
    [closedRoadIds, floodedRoadIds],
  )

  const handleApplyScenario = (sc: Scenario) => {
    setActiveScenarioId(sc.id)
    setClosedRoadIds(sc.closed_road_ids)
    setFloodedRoadIds(sc.flooded_road_ids)
    setDemandMultiplier(sc.demand_multiplier)
    setSelectedRouteId(null)
  }

  const handleResetRoads = () => {
    setActiveScenarioId('baseline')
    setClosedRoadIds([])
    setFloodedRoadIds([])
    setDemandMultiplier(1.0)
    setRiskWeight(1.0)
    setSelectedRouteId(null)
  }

  const handleRunQuantum = async (shots: number, layers: number) => {
    setQuantumLoading(true)
    setQuantumError(null)
    try {
      const res = await fetchQuantumDemo({
        closed_road_ids: closedRoadIds,
        flooded_road_ids: floodedRoadIds,
        shots,
        layers,
      })
      setQuantumResult(res)
    } catch (err) {
      setQuantumError(err instanceof Error ? err.message : 'Quantum simulation failed')
    } finally {
      setQuantumLoading(false)
    }
  }

  const handleSaveSnapshot = async () => {
    const scName =
      region.scenarios.find((s) => s.id === activeScenarioId)?.name ?? 'Custom Road Closure Run'
    const res = await saveSnapshotRun(scName, demandMultiplier, plan, relief)
    setRunStorage(res.storage)
    setSavedRuns((prev) => [res.record, ...prev].slice(0, 12))
    setSaveToast(
      res.storage === 'supabase'
        ? 'Snapshot saved to Supabase PostgreSQL'
        : 'Snapshot saved locally (add Supabase env keys for cloud sync)',
    )
    setTimeout(() => setSaveToast(null), 3200)
  }

  const solverLabel = useMemo(() => {
    switch (plan.solver_used) {
      case 'ortools_min_cost_flow':
        return 'OR-Tools MCF'
      case 'networkx_min_cost_flow':
        return 'NetworkX MCF'
      default:
        return 'Browser Fallback'
    }
  }, [plan.solver_used])

  return (
    <div className="flex min-h-screen flex-col bg-[#070d1a] text-slate-100">
      {/* Top Operations Header */}
      <header className="sticky top-0 z-50 border-b border-slate-800/90 bg-slate-950/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-cyan-400 text-slate-950 shadow-lg shadow-sky-500/20">
              <Shield className="h-5 w-5" strokeWidth={2.4} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-white">CycloneGuard</span>
                <Badge variant="default" className="text-[9px]">Mangaluru Demo</Badge>
              </div>
              <p className="text-[10px] text-slate-400">
                Evacuation &amp; Relief Solver · Hybrid Quantum Optimization
              </p>
            </div>
          </div>

          {/* Live Cyclone Telemetry Ticker */}
          <div className="hidden xl:flex items-center gap-4 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              {region.meta.cyclone_name}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Wind className="h-3 w-3 text-sky-400" /> {region.meta.wind_kmh} km/h
            </span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Waves className="h-3 w-3 text-cyan-400" /> Surge {region.meta.storm_surge_m}m
            </span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Gauge className="h-3 w-3 text-violet-400" /> {region.meta.pressure_hpa} hPa
            </span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Clock className="h-3 w-3 text-red-400" /> ETA {region.meta.landfall_eta_hours}h
            </span>
          </div>

          {/* Status pills + Save action */}
          <div className="flex items-center gap-2">
            <Badge variant={backendOnline ? 'success' : 'warning'}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${backendOnline ? 'bg-emerald-400' : 'bg-amber-400'}`}
              />
              {backendOnline ? `API Live · ${solverLabel}` : 'Fallback Mode'}
            </Badge>
            <Badge variant={isSupabaseConfigured ? 'success' : 'secondary'} className="hidden sm:inline-flex">
              <Database className="h-2.5 w-2.5" />
              {isSupabaseConfigured ? 'Supabase' : 'Local Store'}
            </Badge>
            <Button variant="outline" size="sm" onClick={handleSaveSnapshot}>
              <BookmarkPlus className="h-3.5 w-3.5" /> Save Run
            </Button>
          </div>
        </div>

        {/* Navigation Row */}
        <div className="border-t border-slate-800/70 bg-slate-950/80">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between px-4 py-1.5 gap-3">
            <nav className="flex items-center gap-1">
              {[
                { id: 'map', label: 'Operations Map', icon: MapIcon },
                { id: 'relief', label: 'Relief Logistics', icon: Package },
                { id: 'quantum', label: 'Quantum Lab (Qiskit)', icon: Atom },
                { id: 'data', label: 'Architecture & Runs', icon: Database },
              ].map((tab) => {
                const Icon = tab.icon
                const active = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as MainTab)}
                    className={`cursor-pointer inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? tab.id === 'quantum'
                          ? 'bg-violet-500/20 text-violet-200 border border-violet-500/40'
                          : 'bg-sky-500/15 text-sky-300 border border-sky-500/35'
                        : 'text-slate-400 border border-transparent hover:bg-slate-900 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                )
              })}
            </nav>

            <div className="hidden md:flex items-center gap-2 text-[10px] text-slate-400">
              {optimizing && (
                <span className="inline-flex items-center gap-1 text-sky-400">
                  <RefreshCw className="h-3 w-3 animate-spin" /> Replanning...
                </span>
              )}
              <span>Compute: <span className="font-mono text-slate-200">{plan.compute_time_ms} ms</span></span>
              <span>·</span>
              <span>{region.meta.advisory_note}</span>
            </div>
          </div>
        </div>
      </header>

      {saveToast && (
        <div className="fixed bottom-4 right-4 z-[1000] flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/95 px-3.5 py-2 text-xs text-emerald-200 shadow-2xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {saveToast}
        </div>
      )}

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 space-y-3 p-4">
        {/* KPI Strip */}
        <section className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
          <Card>
            <CardContent className="p-3">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
                <span>Evacuees Assigned</span>
                <Users className="h-3.5 w-3.5 text-sky-400" />
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-mono text-xl font-bold text-white">
                  {formatNumber(plan.total_assigned)}
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  / {formatNumber(plan.total_evac_target)}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-3">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
                <span>Coverage</span>
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span
                  className={`font-mono text-xl font-bold ${
                    plan.total_unassigned > 0 ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {plan.coverage_pct}%
                </span>
                {plan.total_unassigned > 0 && (
                  <span className="text-[10px] font-semibold text-red-400">
                    {formatNumber(plan.total_unassigned)} unserved
                  </span>
                )}
              </div>
              <Progress
                value={plan.coverage_pct}
                className="mt-1.5"
                indicatorClassName={plan.total_unassigned > 0 ? 'bg-amber-400' : 'bg-emerald-400'}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-3">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
                <span>Avg / Max ETA</span>
                <Clock className="h-3.5 w-3.5 text-cyan-400" />
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-mono text-xl font-bold text-white">
                  {plan.avg_travel_min}
                </span>
                <span className="text-[11px] text-slate-400">min avg</span>
                <span className="text-[10px] font-mono text-slate-500 ml-auto">
                  max {plan.max_travel_min}m
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-3">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
                <span>Routes &amp; Closures</span>
                <Route className="h-3.5 w-3.5 text-amber-400" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-xl font-bold text-white">{plan.active_routes}</span>
                <span className="text-[10px] text-slate-400">routes</span>
                <span className="ml-auto font-mono text-[11px] text-red-400">
                  {closedRoadIds.length}C ·{' '}
                  <span className="text-amber-400">{floodedRoadIds.length}F</span>
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="col-span-2 md:col-span-1">
            <CardContent className="p-3">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
                <span>{durationDays}d Relief Est.</span>
                <Package className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-300 truncate">
                {formatINR(relief.estimated_cost_inr)}
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Active View */}
        {activeTab === 'map' && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12" style={{ minHeight: '610px' }}>
            {/* Interactive Map */}
            <div className="lg:col-span-8 min-h-[500px] lg:min-h-[610px]">
              <EvacuationMap
                region={region}
                plan={plan}
                closedRoadIds={closedRoadIds}
                floodedRoadIds={floodedRoadIds}
                selectedRouteId={selectedRouteId}
                onCycleRoadStatus={handleCycleRoadStatus}
                onSelectRoute={setSelectedRouteId}
              />
            </div>

            {/* Right Command Drawer */}
            <Card className="lg:col-span-4 flex flex-col max-h-[650px]">
              <CardContent className="flex flex-1 flex-col p-3 overflow-hidden">
                <Tabs
                  value={drawerTab}
                  onValueChange={(v) => setDrawerTab(v as 'routes' | 'shelters' | 'simulate')}
                  className="flex flex-1 flex-col overflow-hidden"
                >
                  <TabsList className="grid w-full grid-cols-3 mb-3">
                    <TabsTrigger value="routes">
                      <Navigation className="h-3 w-3" /> Routes
                    </TabsTrigger>
                    <TabsTrigger value="shelters">
                      <Shield className="h-3 w-3" /> Shelters
                    </TabsTrigger>
                    <TabsTrigger value="simulate">
                      <AlertTriangle className="h-3 w-3" /> Simulate
                    </TabsTrigger>
                  </TabsList>

                  {/* Quick Scenario Pills above Routes/Shelters */}
                  {drawerTab !== 'simulate' && (
                    <div className="mb-2.5 flex flex-wrap gap-1">
                      {region.scenarios.map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => handleApplyScenario(sc)}
                          className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                            activeScenarioId === sc.id
                              ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                              : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {sc.name}
                        </button>
                      ))}
                    </div>
                  )}

                  <TabsContent value="routes" className="flex-1 overflow-y-auto pr-1 space-y-1.5">
                    {plan.unserved_villages.length > 0 && (
                      <div className="rounded-lg border border-red-500/45 bg-red-950/35 p-2.5 text-[11px] text-red-200 mb-2">
                        <div className="font-semibold flex items-center gap-1 mb-0.5">
                          <AlertTriangle className="h-3.5 w-3.5" /> Unserved Villages
                        </div>
                        {plan.unserved_villages.map((u) => (
                          <div key={u.village_id} className="text-[10px]">
                            • <strong>{u.village_name}</strong>: {formatNumber(u.unassigned)} — {u.reason}
                          </div>
                        ))}
                      </div>
                    )}
                    {plan.assignments.map((route) => {
                      const active = selectedRouteId === route.id
                      return (
                        <button
                          key={route.id}
                          type="button"
                          onClick={() => setSelectedRouteId(active ? null : route.id)}
                          className={`w-full cursor-pointer rounded-lg border p-2.5 text-left transition-colors ${
                            active
                              ? 'border-sky-500 bg-sky-500/15'
                              : 'border-slate-800 bg-slate-950/50 hover:border-slate-700 hover:bg-slate-900'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-100 truncate">
                              {route.village_name} → {route.shelter_name}
                            </span>
                            <span className="shrink-0 font-mono text-xs font-bold text-sky-300">
                              {formatNumber(route.evacuees)}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                            <span className="font-mono">{route.distance_km} km</span>
                            <span>·</span>
                            <span className="font-mono">{route.travel_min} min</span>
                            {route.uses_flooded && (
                              <Badge variant="warning" className="text-[9px] py-0">Flooded Segment</Badge>
                            )}
                          </div>
                        </button>
                      )
                    })}
                  </TabsContent>

                  <TabsContent value="shelters" className="flex-1 overflow-y-auto pr-1 space-y-2">
                    {plan.shelter_utilization.map((su) => {
                      const barColor =
                        su.utilization_pct >= 95
                          ? 'bg-red-500'
                          : su.utilization_pct >= 75
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                      return (
                        <div
                          key={su.shelter_id}
                          className="rounded-lg border border-slate-800 bg-slate-950/50 p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-100 truncate">
                              {su.shelter_name}
                            </span>
                            <span className="font-mono text-[11px] font-bold text-slate-200">
                              {su.utilization_pct}%
                            </span>
                          </div>
                          <Progress value={su.utilization_pct} className="my-1.5" indicatorClassName={barColor} />
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>
                              {formatNumber(su.total_occupancy)} / {formatNumber(su.capacity)} occupied
                            </span>
                            <span className="font-mono text-sky-300">
                              +{formatNumber(su.assigned_incoming)} assigned
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </TabsContent>

                  <TabsContent value="simulate" className="flex-1 overflow-y-auto pr-1">
                    <SimulationPanel
                      scenarios={region.scenarios}
                      activeScenarioId={activeScenarioId}
                      roads={region.roads}
                      closedRoadIds={closedRoadIds}
                      floodedRoadIds={floodedRoadIds}
                      demandMultiplier={demandMultiplier}
                      riskWeight={riskWeight}
                      solverPref={solverPref}
                      plan={plan}
                      onApplyScenario={handleApplyScenario}
                      onCycleRoadStatus={handleCycleRoadStatus}
                      onResetRoads={handleResetRoads}
                      onDemandChange={setDemandMultiplier}
                      onRiskWeightChange={setRiskWeight}
                      onSolverChange={setSolverPref}
                    />
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === 'relief' && (
          <ReliefPanel
            relief={relief}
            durationDays={durationDays}
            bufferPct={bufferPct}
            onDurationChange={setDurationDays}
            onBufferChange={setBufferPct}
          />
        )}

        {activeTab === 'quantum' && (
          <QuantumPanel
            result={quantumResult}
            loading={quantumLoading}
            error={quantumError}
            backendOnline={backendOnline}
            closedCount={closedRoadIds.length}
            floodedCount={floodedRoadIds.length}
            onRun={handleRunQuantum}
          />
        )}

        {activeTab === 'data' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>System &amp; Solver Stack Status</CardTitle>
                <CardDescription>Live backend capability checks (never invented).</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {[
                  { label: 'Frontend', value: 'React 19 + Vite + TypeScript + Tailwind v4 + shadcn/ui', ok: true },
                  { label: 'Mapping Engine', value: 'Leaflet + CartoDB Dark / OpenStreetMap', ok: true },
                  {
                    label: 'FastAPI Backend',
                    value: backendOnline ? 'Connected (/api/health OK)' : 'Offline (Browser fallback active)',
                    ok: backendOnline,
                  },
                  {
                    label: 'OR-Tools Min-Cost Flow',
                    value: health?.ortools_available ? 'Installed & active' : 'Not detected / fallback to NetworkX',
                    ok: Boolean(health?.ortools_available),
                  },
                  {
                    label: 'Qiskit Simulator',
                    value: health?.qiskit_available
                      ? `Qiskit ${health.qiskit_version} (StatevectorSampler)`
                      : 'Unavailable while backend offline',
                    ok: Boolean(health?.qiskit_available),
                  },
                  {
                    label: 'Supabase PostgreSQL',
                    value: isSupabaseConfigured
                      ? 'Configured via VITE_SUPABASE_URL'
                      : 'Schema ready at supabase/schema.sql (using localStorage fallback)',
                    ok: isSupabaseConfigured,
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2"
                  >
                    <span className="font-medium text-slate-300">{row.label}</span>
                    <Badge variant={row.ok ? 'success' : 'warning'}>{row.value}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Saved Scenario Snapshots</CardTitle>
                <CardDescription>
                  Storage target:{' '}
                  <strong>{runStorage === 'supabase' ? 'Supabase PostgreSQL' : 'Browser localStorage'}</strong>
                </CardDescription>
              </CardHeader>
              <CardContent>
                {savedRuns.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    No snapshots saved yet. Click <strong>Save Run</strong> in the top bar to log the current evacuation plan.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {savedRuns.map((run) => (
                      <div
                        key={run.id}
                        className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-100">{run.scenario_name}</span>
                          <span className="text-[10px] font-mono text-slate-500">
                            {new Date(run.created_at).toLocaleTimeString()}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-400">
                          <span>Assigned: <strong className="text-sky-300">{formatNumber(run.total_assigned)}</strong>/{formatNumber(run.total_evac_target)}</span>
                          <span>Avg ETA: <strong>{run.avg_travel_min}m</strong></span>
                          <span>Closures: <strong>{run.closed_road_ids.length}</strong></span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </div>
  )
}

export default App
