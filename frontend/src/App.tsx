import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Atom,
  BarChart3,
  BookmarkPlus,
  CheckCircle2,
  Database,
  Flame,
  Home,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  Navigation,
  Package,
  RefreshCw,
  Route,
  Shield,
  Users,
  Wind,
  X,
} from 'lucide-react'
import { EvacuationMap } from '@/components/EvacuationMap'
import { QuantumPanel } from '@/components/QuantumPanel'
import { ReliefPanel } from '@/components/ReliefPanel'
import { SimulationPanel } from '@/components/SimulationPanel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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
  ActivityEvent,
  HealthStatus,
  OptimizationPlan,
  QuantumResult,
  RegionPayload,
  ReliefReport,
  SavedRunRecord,
  Scenario,
  Shelter,
  SolverPreference,
  Village,
} from '@/lib/types'
import { formatNumber } from '@/lib/utils'
import { DashboardPage } from '@/pages/DashboardPage'
import { OptimizationPage } from '@/pages/OptimizationPage'
import { ReportsPage } from '@/pages/ReportsPage'
import { ShelterManagementPage } from '@/pages/ShelterManagementPage'
import { SimulationPage } from '@/pages/SimulationPage'
import { VillageManagementPage } from '@/pages/VillageManagementPage'

type PageId =
  | 'dashboard'
  | 'map'
  | 'villages'
  | 'shelters'
  | 'optimization'
  | 'quantum'
  | 'relief'
  | 'simulation'
  | 'reports'

interface NavSection {
  title: string
  items: { id: PageId; label: string; icon: typeof LayoutDashboard; accent?: 'quantum' | 'alert' }[]
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Operations',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'map', label: 'Evacuation Map', icon: MapIcon },
      { id: 'simulation', label: 'Disaster Simulation', icon: Flame, accent: 'alert' },
    ],
  },
  {
    title: 'Assets & Planning',
    items: [
      { id: 'villages', label: 'Village Management', icon: Users },
      { id: 'shelters', label: 'Shelter Management', icon: Home },
      { id: 'relief', label: 'Relief Management', icon: Package },
    ],
  },
  {
    title: 'Solvers & Analytics',
    items: [
      { id: 'optimization', label: 'Evacuation Optimization', icon: Route },
      { id: 'quantum', label: 'Quantum Optimization', icon: Atom, accent: 'quantum' },
      { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
    ],
  },
]

export function App() {
  const [region, setRegion] = useState<RegionPayload>(FALLBACK_REGION)
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [backendOnline, setBackendOnline] = useState(false)

  const [activePage, setActivePage] = useState<PageId>('dashboard')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [drawerTab, setDrawerTab] = useState<'routes' | 'shelters' | 'simulate'>('routes')

  const [activeScenarioId, setActiveScenarioId] = useState('baseline')
  const [closedRoadIds, setClosedRoadIds] = useState<string[]>([])
  const [floodedRoadIds, setFloodedRoadIds] = useState<string[]>([])
  const [unavailableShelterIds, setUnavailableShelterIds] = useState<string[]>([])
  const [capacityOverrides, setCapacityOverrides] = useState<Record<string, number>>({})
  const [villageOverrides, setVillageOverrides] = useState<Record<string, number>>({})
  const [previousPlan, setPreviousPlan] = useState<OptimizationPlan | null>(null)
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
  const [activityLog, setActivityLog] = useState<ActivityEvent[]>([])

  const pushActivity = useCallback(
    (type: ActivityEvent['type'], title: string, detail: string) => {
      const event: ActivityEvent = {
        id: crypto.randomUUID(),
        type,
        title,
        detail,
        timestamp: new Date().toISOString(),
      }
      setActivityLog((prev) => [event, ...prev].slice(0, 15))
    },
    [],
  )

  // Fetch initial backend health, region data, and saved snapshots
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

  // Re-run optimization & relief whenever scenario inputs or shelter capacities change
  const recompute = useCallback(async () => {
    setOptimizing(true)
    const params = {
      closed_road_ids: closedRoadIds,
      flooded_road_ids: floodedRoadIds,
      shelter_capacity_overrides: capacityOverrides,
      village_demand_overrides: villageOverrides,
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
      pushActivity(
        'optimization',
        `Solved via ${optRes.solver_used}`,
        `${formatNumber(optRes.total_assigned)}/${formatNumber(optRes.total_evac_target)} assigned · ${optRes.avg_travel_min}m avg · ${optRes.compute_time_ms}ms`,
      )
    } catch {
      const fallbackPlan = runClientFallbackOptimize(
        region,
        closedRoadIds,
        floodedRoadIds,
        demandMultiplier,
        riskWeight,
        capacityOverrides,
      )
      setPlan(fallbackPlan)
      setRelief(runClientFallbackRelief(fallbackPlan, durationDays, bufferPct))
      setBackendOnline(false)
      pushActivity(
        'optimization',
        'Solved via browser fallback',
        `${formatNumber(fallbackPlan.total_assigned)}/${formatNumber(fallbackPlan.total_evac_target)} assigned (backend offline)`,
      )
    } finally {
      setOptimizing(false)
    }
  }, [
    closedRoadIds,
    floodedRoadIds,
    capacityOverrides,
    villageOverrides,
    demandMultiplier,
    solverPref,
    riskWeight,
    durationDays,
    bufferPct,
    region,
    pushActivity,
  ])

  useEffect(() => {
    const timer = setTimeout(() => {
      void recompute()
    }, 90)
    return () => clearTimeout(timer)
  }, [recompute])

  const navigate = (page: string) => {
    setActivePage(page as PageId)
    setMobileMenuOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleCycleRoadStatus = useCallback(
    (roadId: string) => {
      setActiveScenarioId('custom')
      const roadName = region.roads.find((r) => r.id === roadId)?.name ?? roadId
      const isClosed = closedRoadIds.includes(roadId)
      const isFlooded = floodedRoadIds.includes(roadId)
      if (isClosed) {
        setClosedRoadIds((prev) => prev.filter((id) => id !== roadId))
        pushActivity('simulation', `Road reopened: ${roadName}`, 'Segment restored for routing.')
      } else if (isFlooded) {
        setFloodedRoadIds((prev) => prev.filter((id) => id !== roadId))
        setClosedRoadIds((prev) => [...prev, roadId])
        pushActivity('simulation', `Road closed: ${roadName}`, 'Triggering inland reroute.')
      } else {
        setFloodedRoadIds((prev) => [...prev, roadId])
        pushActivity('simulation', `Flooding flagged: ${roadName}`, 'Applying 1.85× travel penalty.')
      }
    },
    [closedRoadIds, floodedRoadIds, region.roads, pushActivity],
  )

  const handleApplyScenario = (sc: Scenario) => {
    setPreviousPlan(plan)
    setActiveScenarioId(sc.id)
    setClosedRoadIds(sc.closed_road_ids)
    setFloodedRoadIds(sc.flooded_road_ids)
    setDemandMultiplier(sc.demand_multiplier)
    setSelectedRouteId(null)
    pushActivity(
      'simulation',
      `Scenario: ${sc.name}`,
      `${sc.closed_road_ids.length} closed, ${sc.flooded_road_ids.length} flooded, ${sc.demand_multiplier}× demand`,
    )
  }

  const handleResetRoads = () => {
    setPreviousPlan(plan)
    setActiveScenarioId('baseline')
    setClosedRoadIds([])
    setFloodedRoadIds([])
    setUnavailableShelterIds([])
    setCapacityOverrides({})
    setVillageOverrides({})
    setDemandMultiplier(1.0)
    setRiskWeight(1.0)
    setRegion((prev) => ({ ...prev, villages: FALLBACK_REGION.villages }))
    setSelectedRouteId(null)
    pushActivity('simulation', 'Reset to baseline', 'All roads open, shelter capacities & village risks restored.')
  }

  const handleRunSimulation = (config: {
    closedRoadIds: string[]
    floodedRoadIds: string[]
    unavailableShelterIds: string[]
    capacityOverrides: Record<string, number>
    demandMultiplier: number
    villageRiskChanges: { id: string; vulnerability: Village['vulnerability']; evac_target: number }[]
    label: string
  }) => {
    setPreviousPlan(plan)
    setActiveScenarioId('custom')
    setClosedRoadIds(config.closedRoadIds)
    setFloodedRoadIds(config.floodedRoadIds)
    setUnavailableShelterIds(config.unavailableShelterIds)
    setCapacityOverrides(config.capacityOverrides)
    setDemandMultiplier(config.demandMultiplier)
    if (config.villageRiskChanges.length > 0) {
      const patchMap = new Map(config.villageRiskChanges.map((c) => [c.id, c]))
      setRegion((prev) => ({
        ...prev,
        villages: prev.villages.map((v) => {
          const p = patchMap.get(v.id)
          return p ? { ...v, vulnerability: p.vulnerability, evac_target: p.evac_target } : v
        }),
      }))
      setVillageOverrides((prev) => {
        const next = { ...prev }
        for (const c of config.villageRiskChanges) {
          next[c.id] = c.evac_target
        }
        return next
      })
    }
    setSelectedRouteId(null)
    pushActivity('simulation', `Ran ${config.label}`, 'Captured previous plan snapshot for before/after comparison.')
  }

  const handleUpdateVillage = (id: string, patch: Partial<Village>) => {
    setRegion((prev) => ({
      ...prev,
      villages: prev.villages.map((v) => (v.id === id ? { ...v, ...patch } : v)),
    }))
    if (typeof patch.evac_target === 'number') {
      setVillageOverrides((prev) => ({ ...prev, [id]: patch.evac_target! }))
    }
    const name = region.villages.find((v) => v.id === id)?.name ?? id
    pushActivity('village', `Updated village: ${name}`, Object.keys(patch).join(', '))
  }

  const handleAddVillage = (v: Village) => {
    setRegion((prev) => ({ ...prev, villages: [v, ...prev.villages] }))
    pushActivity('village', `Added zone: ${v.name}`, `Pop ${formatNumber(v.population)} · target ${formatNumber(v.evac_target)}`)
  }

  const handleDeleteVillage = (id: string) => {
    const name = region.villages.find((v) => v.id === id)?.name ?? id
    setRegion((prev) => ({ ...prev, villages: prev.villages.filter((v) => v.id !== id) }))
    pushActivity('village', `Removed custom zone: ${name}`, 'Deleted from registry.')
  }

  const handleUpdateShelterCapacity = (shelterId: string, capacity: number) => {
    setCapacityOverrides((prev) => ({ ...prev, [shelterId]: capacity }))
    const name = region.shelters.find((s) => s.id === shelterId)?.name ?? shelterId
    pushActivity('shelter', `Capacity set: ${name}`, `${formatNumber(capacity)} beds`)
  }

  const handleToggleAmenity = (
    shelterId: string,
    key: 'has_medical' | 'has_generator' | 'has_water_plant',
  ) => {
    setRegion((prev) => ({
      ...prev,
      shelters: prev.shelters.map((s) => (s.id === shelterId ? { ...s, [key]: !s[key] } : s)),
    }))
  }

  const handleAddShelter = (shelter: Shelter) => {
    setRegion((prev) => ({ ...prev, shelters: [shelter, ...prev.shelters] }))
  }

  const handleRunQuantum = async (shots: number, layers: number, useLiveClosures: boolean) => {
    setQuantumLoading(true)
    setQuantumError(null)
    try {
      const res = await fetchQuantumDemo({
        closed_road_ids: useLiveClosures ? closedRoadIds : [],
        flooded_road_ids: useLiveClosures ? floodedRoadIds : [],
        shots,
        layers,
      })
      setQuantumResult(res)
      pushActivity(
        'quantum',
        'Qiskit QAOA run complete',
        `Best |${res.best_sampled?.bitstring}⟩ vs exact |${res.exact_optimal.bitstring}⟩ (${((res.probability_of_optimal ?? 0) * 100).toFixed(1)}% opt prob)`,
      )
    } catch (err) {
      setQuantumError(err instanceof Error ? err.message : 'Quantum simulation failed')
    } finally {
      setQuantumLoading(false)
    }
  }

  const activeScenarioName =
    region.scenarios.find((s) => s.id === activeScenarioId)?.name ?? 'Custom Closure Scenario'

  const handleSaveSnapshot = async () => {
    const res = await saveSnapshotRun(activeScenarioName, demandMultiplier, plan, relief)
    setRunStorage(res.storage)
    setSavedRuns((prev) => [res.record, ...prev].slice(0, 12))
    pushActivity(
      'snapshot',
      `Snapshot saved (${res.storage})`,
      `${activeScenarioName} · ${formatNumber(plan.total_assigned)} assigned`,
    )
    setSaveToast(
      res.storage === 'supabase'
        ? 'Snapshot saved to Supabase PostgreSQL'
        : 'Snapshot saved locally (connect Supabase for cloud sync)',
    )
    setTimeout(() => setSaveToast(null), 3200)
  }

  const solverLabel = useMemo(() => {
    switch (plan.solver_used) {
      case 'ortools_min_cost_flow':
        return 'OR-Tools'
      case 'networkx_min_cost_flow':
        return 'NetworkX'
      default:
        return 'Fallback'
    }
  }, [plan.solver_used])

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3.5">
        <button
          type="button"
          onClick={() => navigate('dashboard')}
          className="cursor-pointer flex items-center gap-2.5 text-left"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-cyan-500 text-slate-950 shadow-lg shadow-sky-500/20">
            <Shield className="h-5 w-5" strokeWidth={2.4} />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">CycloneGuard</div>
            <div className="text-[10px] text-sky-400 font-medium">Mangaluru Command</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {NAV_SECTIONS.map((sec) => (
          <div key={sec.title}>
            <div className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {sec.title}
            </div>
            <div className="space-y-0.5">
              {sec.items.map((item) => {
                const Icon = item.icon
                const active = activePage === item.id
                const activeClass =
                  item.accent === 'quantum'
                    ? 'bg-violet-500/15 text-violet-200 border-violet-500/40'
                    : item.accent === 'alert'
                      ? 'bg-amber-500/15 text-amber-200 border-amber-500/40'
                      : 'bg-sky-500/15 text-sky-300 border-sky-500/35'

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full cursor-pointer flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                      active
                        ? activeClass
                        : 'border-transparent text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Storm Status Card */}
      <div className="border-t border-slate-800/80 p-3">
        <div className="rounded-xl border border-amber-500/30 bg-slate-900/80 p-2.5 text-[11px]">
          <div className="flex items-center justify-between mb-1">
            <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
              <Wind className="h-3 w-3" /> {region.meta.cyclone_name.split(' (')[0]}
            </span>
            <span className="font-mono text-[10px] text-red-400">ETA {region.meta.landfall_eta_hours}h</span>
          </div>
          <div className="text-[10px] text-slate-400">
            {region.meta.wind_kmh} km/h · Surge {region.meta.storm_surge_m}m · {region.meta.pressure_hpa} hPa
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-[#070d1a] text-slate-100">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/90 bg-slate-950/95 backdrop-blur-md z-40">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative flex w-64 max-w-[80vw] flex-col border-r border-slate-800 bg-slate-950 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col lg:pl-60 min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden cursor-pointer rounded-md border border-slate-800 bg-slate-900 p-1.5 text-slate-300 hover:text-white"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 truncate">
                <span className="font-semibold text-slate-200">{region.meta.name}</span>
                <span className="text-slate-600">•</span>
                <span>{optimizing ? 'Replanning...' : `${plan.compute_time_ms} ms solve`}</span>
                {optimizing && <RefreshCw className="h-3 w-3 animate-spin text-sky-400" />}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Badge variant={backendOnline ? 'success' : 'warning'}>
                <span
                  className={`h-1.5 w-1.5 rounded-full ${backendOnline ? 'bg-emerald-400' : 'bg-amber-400'}`}
                />
                {backendOnline ? `${solverLabel} Live` : 'Fallback'}
              </Badge>
              <Badge variant={isSupabaseConfigured ? 'success' : 'secondary'} className="hidden sm:inline-flex">
                <Database className="h-2.5 w-2.5" />
                {isSupabaseConfigured ? 'Supabase' : 'Local'}
              </Badge>
              <Button variant="outline" size="sm" onClick={handleSaveSnapshot}>
                <BookmarkPlus className="h-3.5 w-3.5" /> Save Run
              </Button>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 md:p-5 max-w-[1520px] w-full mx-auto">
          {activePage === 'dashboard' && (
            <DashboardPage
              region={region}
              plan={plan}
              closedRoadIds={closedRoadIds}
              floodedRoadIds={floodedRoadIds}
              capacityOverrides={capacityOverrides}
              selectedRouteId={selectedRouteId}
              activeScenarioName={activeScenarioName}
              activityLog={activityLog}
              onCycleRoadStatus={handleCycleRoadStatus}
              onSelectRoute={setSelectedRouteId}
              onNavigate={navigate}
            />
          )}

          {activePage === 'map' && (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-12" style={{ minHeight: 'calc(100vh - 96px)' }}>
              <div className="xl:col-span-8 min-h-[520px] xl:min-h-[calc(100vh-100px)]">
                <EvacuationMap
                  region={region}
                  plan={plan}
                  closedRoadIds={closedRoadIds}
                  floodedRoadIds={floodedRoadIds}
                  selectedRouteId={selectedRouteId}
                  onCycleRoadStatus={handleCycleRoadStatus}
                  onSelectRoute={setSelectedRouteId}
                  minHeight="calc(100vh - 102px)"
                />
              </div>

              <Card className="xl:col-span-4 flex flex-col max-h-[calc(100vh-100px)]">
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
                                <Badge variant="warning" className="text-[9px] py-0">Flooded</Badge>
                              )}
                            </div>
                          </button>
                        )
                      })}
                    </TabsContent>

                    <TabsContent value="shelters" className="flex-1 overflow-y-auto pr-1 space-y-2">
                      {plan.shelter_utilization.map((su) => (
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
                          <Progress
                            value={su.utilization_pct}
                            className="my-1.5"
                            indicatorClassName={
                              su.utilization_pct >= 95
                                ? 'bg-red-500'
                                : su.utilization_pct >= 75
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-400'
                            }
                          />
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>{formatNumber(su.total_occupancy)} / {formatNumber(su.capacity)}</span>
                            <span className="font-mono text-sky-300">+{formatNumber(su.assigned_incoming)}</span>
                          </div>
                        </div>
                      ))}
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

          {activePage === 'villages' && (
            <VillageManagementPage
              villages={region.villages}
              plan={plan}
              onUpdateVillage={handleUpdateVillage}
              onAddVillage={handleAddVillage}
              onDeleteVillage={handleDeleteVillage}
            />
          )}

          {activePage === 'shelters' && (
            <ShelterManagementPage
              shelters={region.shelters}
              plan={plan}
              capacityOverrides={capacityOverrides}
              onUpdateCapacity={handleUpdateShelterCapacity}
              onToggleAmenity={handleToggleAmenity}
              onAddShelter={handleAddShelter}
              onResetOverrides={() => setCapacityOverrides({})}
            />
          )}

          {activePage === 'optimization' && (
            <OptimizationPage
              plan={plan}
              demandMultiplier={demandMultiplier}
              riskWeight={riskWeight}
              solverPref={solverPref}
              optimizing={optimizing}
              onDemandChange={setDemandMultiplier}
              onRiskWeightChange={setRiskWeight}
              onSolverChange={setSolverPref}
              onRunNow={() => void recompute()}
              onJumpToRoute={(routeId) => {
                setSelectedRouteId(routeId)
                navigate('map')
              }}
            />
          )}

          {activePage === 'quantum' && (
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

          {activePage === 'relief' && (
            <ReliefPanel
              relief={relief}
              durationDays={durationDays}
              bufferPct={bufferPct}
              onDurationChange={setDurationDays}
              onBufferChange={setBufferPct}
            />
          )}

          {activePage === 'simulation' && (
            <SimulationPage
              region={region}
              plan={plan}
              previousPlan={previousPlan}
              activeScenarioId={activeScenarioId}
              closedRoadIds={closedRoadIds}
              floodedRoadIds={floodedRoadIds}
              unavailableShelterIds={unavailableShelterIds}
              capacityOverrides={capacityOverrides}
              selectedRouteId={selectedRouteId}
              demandMultiplier={demandMultiplier}
              optimizing={optimizing}
              onApplyScenario={handleApplyScenario}
              onCycleRoadStatus={handleCycleRoadStatus}
              onResetAll={handleResetRoads}
              onSelectRoute={setSelectedRouteId}
              onRunSimulation={handleRunSimulation}
            />
          )}

          {activePage === 'reports' && (
            <ReportsPage
              region={region}
              plan={plan}
              relief={relief}
              health={health}
              backendOnline={backendOnline}
              isSupabaseConfigured={isSupabaseConfigured}
              savedRuns={savedRuns}
              runStorage={runStorage}
              onSaveSnapshot={() => void handleSaveSnapshot()}
            />
          )}
        </main>
      </div>

      {saveToast && (
        <div className="fixed bottom-4 right-4 z-[1000] flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/95 px-3.5 py-2 text-xs text-emerald-200 shadow-2xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {saveToast}
        </div>
      )}
    </div>
  )
}

export default App
