import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
  LogOut,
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
import { IndiaCycloneMap } from '@/components/IndiaCycloneMap'
import { InterStateAccessPanel } from '@/components/InterStateAccessPanel'
import { QuantumPanel } from '@/components/QuantumPanel'
import { ReliefPanel } from '@/components/ReliefPanel'
import { SimulationPanel } from '@/components/SimulationPanel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  fetchCycloneScenarios,
  fetchCycloneStatus,
  fetchDecisionSupportPlan,
  fetchDistrictBoundaries,
  fetchHealth,
  fetchQuantumDemo,
  fetchRegion,
  fetchStateBoundaries,
  fetchThreeWayBenchmark,
  postUpdateDisasterPlan,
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
  CompletionTimeMetrics,
  CycloneScenarioMeta,
  CycloneStatusPayload,
  HealthStatus,
  OptimizationPlan,
  OptimizationRecommendation,
  PlanChangeExplanation,
  QuantumResult,
  RegionPayload,
  ReliefDispatchItem,
  ReliefReport,
  SavedRunRecord,
  Scenario,
  Shelter,
  SolverPreference,
  SynchronizedPlanPayload,
  ThreeWayBenchmarkResponse,
  Village,
} from '@/lib/types'
import { formatNumber } from '@/lib/utils'
import { getBedStatus } from '@/lib/shelterStatus'
import {
  fetchMeApi,
  fetchNationalMapOverviewApi,
  fetchNationalSummaryApi,
  fetchSyncPulseApi,
  loadStoredToken,
  logoutApi,
  saveStoredToken,
  type AuthUser,
  type NationalMapOverviewPayload,
  type NationalSummaryPayload,
  type SyncPulsePayload,
} from '@/lib/auth'
import {
  fetchScopedCycloneStatus,
  fetchScopedDistrictBoundaries,
  fetchScopedStateBoundaries,
  fetchScopedSyncPlan,
} from '@/lib/interstate'
import { ALL_CORRIDOR_STATES } from '@/lib/placeCorridors'
import { fetchRoadRoutes, type RoadRouteOption, type RouteMode } from '@/lib/routing'
import { AccessControlPage } from '@/pages/AccessControlPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { LoginScreen } from '@/pages/LoginScreen'
import { IndiaCyclonePage } from '@/pages/IndiaCyclonePage'
import { OptimizationPage } from '@/pages/OptimizationPage'
import { ReportsPage } from '@/pages/ReportsPage'
import { ShelterManagementPage } from '@/pages/ShelterManagementPage'
import { SimulationPage } from '@/pages/SimulationPage'
import { VillageManagementPage } from '@/pages/VillageManagementPage'

type PageId =
  | 'dashboard'
  | 'cyclone'
  | 'map'
  | 'villages'
  | 'shelters'
  | 'optimization'
  | 'quantum'
  | 'relief'
  | 'simulation'
  | 'reports'
  | 'access'

interface NavSection {
  title: string
  items: { id: PageId; label: string; icon: typeof LayoutDashboard; accent?: 'quantum' | 'alert' }[]
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Operations',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'cyclone', label: 'India Cyclone Tracker', icon: Wind, accent: 'alert' },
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
      { id: 'access', label: 'Role Access & Login', icon: Shield },
    ],
  },
]

const STATE_EVAC_SCENARIOS: { state: string; label: string; scenarioId: string }[] = [
  { state: 'Gujarat', label: 'Gujarat', scenarioId: 'gujarat_replay' },
  { state: 'Maharashtra', label: 'Maharashtra', scenarioId: 'maharashtra_mumbai' },
  { state: 'Goa', label: 'Goa', scenarioId: 'goa_coastal' },
  { state: 'Karnataka', label: 'Karnataka', scenarioId: 'karavali_demo' },
  { state: 'Kerala', label: 'Kerala', scenarioId: 'kerala_coastal' },
  { state: 'Tamil Nadu', label: 'Tamil Nadu', scenarioId: 'tamil_nadu' },
  { state: 'Andhra Pradesh', label: 'Andhra Pradesh', scenarioId: 'andhra_pradesh' },
  { state: 'Telangana', label: 'Telangana', scenarioId: 'telangana_inland' },
  { state: 'Odisha', label: 'Odisha', scenarioId: 'odisha_coastal' },
  { state: 'West Bengal', label: 'West Bengal', scenarioId: 'west_bengal_delta' },
]

export function App() {
  const [region, setRegion] = useState<RegionPayload>(FALLBACK_REGION)
  const initialVillagesRef = useRef<Village[]>(FALLBACK_REGION.villages)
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
  const [villageRiskOverrides, setVillageRiskOverrides] = useState<Record<string, string>>({})
  const [previousPlan, setPreviousPlan] = useState<OptimizationPlan | null>(null)
  const previousPlanRef = useRef<OptimizationPlan | null>(null)
  const [planStatus, setPlanStatus] = useState<'draft' | 'approved' | 'revised'>('draft')
  const [completionMetrics, setCompletionMetrics] = useState<CompletionTimeMetrics | null>(null)
  const [recommendations, setRecommendations] = useState<OptimizationRecommendation[]>([])
  const [reliefDispatches, setReliefDispatches] = useState<ReliefDispatchItem[]>([])
  const [changeExplanation, setChangeExplanation] = useState<PlanChangeExplanation | null>(null)
  const [benchmarkResult, setBenchmarkResult] = useState<ThreeWayBenchmarkResponse | null>(null)
  const [benchmarkLoading, setBenchmarkLoading] = useState(false)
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

  // === Automatic India Cyclone Tracking & 10-State Risk State ===
  const [cycloneStatus, setCycloneStatus] = useState<CycloneStatusPayload | null>(null)
  const [cycloneScenarios, setCycloneScenarios] = useState<CycloneScenarioMeta[]>([])
  const [stateBoundaries, setStateBoundaries] = useState<GeoJSON.FeatureCollection | null>(null)
  const [districtBoundaries, setDistrictBoundaries] = useState<GeoJSON.FeatureCollection | null>(null)
  const [selectedCycloneScenario, setSelectedCycloneScenario] = useState<string>('karavali_demo')
  const [compareCycloneScenario, setCompareCycloneScenario] = useState<string>('')
  const [cycloneHourOffset, setCycloneHourOffset] = useState<number | null>(null)
  const [cycloneAutoPoll, setCycloneAutoPoll] = useState<boolean>(true)
  const [cycloneLoading, setCycloneLoading] = useState<boolean>(false)
  const [cycloneError, setCycloneError] = useState<string | null>(null)
  const [syncPlan, setSyncPlan] = useState<SynchronizedPlanPayload | null>(null)
  const [syncLoading, setSyncLoading] = useState<boolean>(false)
  const [mapViewMode, setMapViewMode] = useState<'india' | 'mangaluru'>('india')
  const [evacMapState, setEvacMapState] = useState<string>('ALL')
  const [selectedIndiaRouteKey, setSelectedIndiaRouteKey] = useState<string | null>(null)
  const [routeMode, setRouteMode] = useState<RouteMode>('safest')
  const [roadRoutesMap, setRoadRoutesMap] = useState<Record<string, RoadRouteOption[]>>({})
  const [selectedRouteOptionIdx, setSelectedRouteOptionIdx] = useState<number>(0)
  const [routingLoading, setRoutingLoading] = useState<boolean>(false)
  const [routingError, setRoutingError] = useState<string | null>(null)
  const [routingReplanNote, setRoutingReplanNote] = useState<string | null>(null)
  const [fitRouteTrigger, setFitRouteTrigger] = useState<number>(0)
  const [authToken, setAuthToken] = useState<string | null>(() => loadStoredToken())
  const [authUser, setAuthUser] = useState<AuthUser | null>(null)
  const [nationalSummary, setNationalSummary] = useState<NationalSummaryPayload | null>(null)
  const [nationalMapData, setNationalMapData] = useState<NationalMapOverviewPayload | null>(null)
  const [syncPulse, setSyncPulse] = useState<SyncPulsePayload | null>(null)
  const [syncSignal, setSyncSignal] = useState<number>(0)
  const lastEventVersionRef = useRef<number | null>(null)

  const pushActivity = useCallback(
    (type: ActivityEvent['type'], title: string, detail: string) => {
      const nowMs = Date.now()
      const event: ActivityEvent = {
        id: crypto.randomUUID(),
        type,
        title,
        detail,
        timestamp: new Date(nowMs).toISOString(),
      }
      setActivityLog((prev) => {
        const recentDup = prev.find(
          (p) =>
            p.type === type &&
            p.title === title &&
            p.detail === detail &&
            nowMs - new Date(p.timestamp).getTime() < 2500,
        )
        if (recentDup) return prev
        return [event, ...prev].slice(0, 15)
      })
    },
    [],
  )

  // Keep browser tab <title> synced dynamically to the active state / jurisdiction
  useEffect(() => {
    const scopeName =
      authUser && authUser.role !== 'SUPER_ADMIN' && authUser.state
        ? authUser.state
        : evacMapState && evacMapState !== 'ALL'
          ? evacMapState
          : null
    document.title = scopeName
      ? `CycloneGuard — ${scopeName} Evacuation & Relief Solver`
      : 'CycloneGuard — Evacuation & Relief Solver'
  }, [authUser, evacMapState])

  // Fetch initial backend health, region data, and saved snapshots
  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const [h, r] = await Promise.all([fetchHealth(), fetchRegion()])
        if (!active) return
        setHealth(h)
        setRegion(r)
        initialVillagesRef.current = r.villages
        setBackendOnline(true)
      } catch {
        if (!active) return
        setBackendOnline(false)
      }

      const history = await fetchRecentRuns()
      if (!active) return
      setRunStorage(history.storage)
      setSavedRuns(history.runs)

      // Load scenario list once; boundaries are ALWAYS fetched strictly by authenticated role below
      try {
        const scRes = await fetchCycloneScenarios()
        if (!active) return
        setCycloneScenarios(scRes.scenarios)
      } catch {
        // Keep page functional even if scenarios fail to load
      }
    })()
    return () => {
      active = false
    }
  }, [])

  const loadCycloneStatus = useCallback(
    async (opts?: { force?: boolean; scenarioId?: string; hourOffset?: number | null; compareId?: string }) => {
      // Never hit public all-India endpoints while authToken is resolving or for non-ADMIN roles
      if (!authToken || !authUser) return
      setCycloneLoading(true)
      setCycloneError(null)
      try {
        const scenId = opts?.scenarioId ?? selectedCycloneScenario
        const hr = opts?.hourOffset !== undefined ? opts.hourOffset : cycloneHourOffset
        const data =
          authUser.role !== 'SUPER_ADMIN'
            ? await fetchScopedCycloneStatus(authToken, {
                scenario_id: scenId,
                hour_offset: hr,
                force_refresh: opts?.force ?? false,
              })
            : await fetchCycloneStatus({
                scenario_id: scenId,
                hour_offset: hr,
                compare_scenario_id: (opts?.compareId !== undefined ? opts.compareId : compareCycloneScenario) || null,
                prefer_live: true,
                force_refresh: opts?.force ?? false,
              })
        setCycloneStatus(data)
      } catch (err) {
        setCycloneError(err instanceof Error ? err.message : 'Unable to fetch cyclone status')
      } finally {
        setCycloneLoading(false)
      }
    },
    [selectedCycloneScenario, cycloneHourOffset, compareCycloneScenario, authToken, authUser],
  )

  const loadSynchronizedPlan = useCallback(
    async (opts?: { scenarioId?: string; hourOffset?: number | null }) => {
      // Never hit public all-India endpoints while authToken is resolving or for non-ADMIN roles
      if (!authToken || !authUser) return
      setSyncLoading(true)
      try {
        const scenId = opts?.scenarioId ?? selectedCycloneScenario
        const hr = opts?.hourOffset !== undefined ? opts.hourOffset : cycloneHourOffset
        const res =
          authUser.role !== 'SUPER_ADMIN'
            ? await fetchScopedSyncPlan(authToken, {
                scenario_id: scenId,
                hour_offset: hr,
                duration_days: durationDays,
              })
            : await postUpdateDisasterPlan({
                scenario_id: scenId,
                hour_offset: hr,
                duration_days: durationDays,
                meals_per_person_day: 3,
                liters_per_person_day: 3,
                med_kits_per_person: 0.15,
                closed_road_ids: closedRoadIds,
              })
        setSyncPlan(res)
      } catch {
        // Keep last valid synchronized snapshot on transient failure
      } finally {
        setSyncLoading(false)
      }
    },
    [selectedCycloneScenario, cycloneHourOffset, durationDays, closedRoadIds, authToken, authUser],
  )

  // Re-fetch strictly backend-scoped GeoJSON boundaries whenever authenticated user changes
  useEffect(() => {
    if (!authToken || !authUser) return
    let active = true
    ;(async () => {
      try {
        const [stGeo, dtGeo] =
          authUser.role === 'SUPER_ADMIN'
            ? await Promise.all([fetchStateBoundaries(), fetchDistrictBoundaries()])
            : await Promise.all([
                fetchScopedStateBoundaries(authToken),
                fetchScopedDistrictBoundaries(authToken),
              ])
        if (!active) return
        setStateBoundaries(stGeo)
        setDistrictBoundaries(dtGeo)
        if (authUser.role === 'SUPER_ADMIN') {
          void Promise.all([
            fetchNationalSummaryApi(authToken),
            fetchNationalMapOverviewApi(authToken),
          ])
            .then(([ns, nm]) => {
              if (active) {
                setNationalSummary(ns)
                setNationalMapData(nm)
              }
            })
            .catch(() => {})
        } else {
          setNationalSummary(null)
          setNationalMapData(null)
        }
      } catch {
        // ignore transient error
      }
    })()
    return () => {
      active = false
    }
  }, [authToken, authUser])

  const loadRoadRouteForAlloc = useCallback(
    async (
      alloc: {
        village_id: string
        shelter_id: string
        state: string
        district: string
      },
      modeOverride?: RouteMode,
      silent = false,
    ) => {
      if (!syncPlan) return
      const v =
        syncPlan.villages.find((it) => it.id === alloc.village_id) ??
        syncPlan.shelters.find((it) => it.id === alloc.village_id)
      const sh = syncPlan.shelters.find((it) => it.id === alloc.shelter_id)
      if (!v || !sh) return
      const key = `${alloc.village_id}->${alloc.shelter_id}`
      if (!silent) {
        setRoutingLoading(true)
        setRoutingError(null)
      }
      try {
        const res = await fetchRoadRoutes(
          {
            origin_lat: v.lat,
            origin_lng: v.lng,
            dest_lat: sh.lat,
            dest_lng: sh.lng,
            mode: modeOverride ?? routeMode,
            cyclone_lat: cycloneStatus?.current_position.lat ?? null,
            cyclone_lng: cycloneStatus?.current_position.lng ?? null,
            wind_kmh: cycloneStatus?.current_position.wind_kmh ?? 0,
            state: alloc.state,
            district: alloc.district,
          },
          authToken,
        )
        if (res.routing_status === 'unavailable' || res.routes.length === 0) {
          if (!silent) setRoutingError(res.error ?? 'Routing service unavailable.')
          return
        }
        setRoadRoutesMap((prev) => ({ ...prev, [key]: res.routes }))
        if (!silent) {
          setSelectedRouteOptionIdx(0)
          setRoutingReplanNote(res.replanning_note)
        }
      } catch (err) {
        if (!silent) setRoutingError(err instanceof Error ? err.message : 'Unable to fetch road route.')
      } finally {
        if (!silent) setRoutingLoading(false)
      }
    },
    [syncPlan, routeMode, cycloneStatus, authToken],
  )

  // Fetch real OSRM road route + alternatives immediately when user selects a route/village or switches mode
  useEffect(() => {
    if (!selectedIndiaRouteKey || !syncPlan) return
    const alloc = syncPlan.allocations.find(
      (a) => `${a.village_id}->${a.shelter_id}` === selectedIndiaRouteKey,
    )
    if (!alloc) return
    const t = window.setTimeout(() => {
      void loadRoadRouteForAlloc(alloc, routeMode, false)
    }, 0)
    return () => window.clearTimeout(t)
  }, [selectedIndiaRouteKey, routeMode, syncPlan, loadRoadRouteForAlloc])

  // Auto-prefetch real OSRM road routes on ALL map pages (batched concurrency so ALL visible corridors show real green/orange/red routes)
  useEffect(() => {
    if (!['dashboard', 'cyclone', 'map', 'simulation'].includes(activePage)) return
    if (!syncPlan || syncPlan.allocations.length === 0) return
    const stateFilter = authUser?.role === 'SUPER_ADMIN'
      ? (evacMapState === 'ALL' ? null : evacMapState.toLowerCase())
      : (authUser?.state?.toLowerCase() ?? null)
    const candidates = syncPlan.allocations
      .filter((a) => !stateFilter || a.state.toLowerCase() === stateFilter)
      .slice(0, 48)
    let cancelled = false
    const isStaleRoute = (a: (typeof candidates)[number]): boolean => {
      const existing = roadRoutesMap[`${a.village_id}->${a.shelter_id}`]
      if (!existing || existing.length === 0) return true
      const v =
        syncPlan.villages.find((it) => it.id === a.village_id) ??
        syncPlan.shelters.find((it) => it.id === a.village_id)
      const sh = syncPlan.shelters.find((it) => it.id === a.shelter_id)
      if (!v || !sh) return false
      const [sLat, sLng] = existing[0].start_coords
      const [dLat, dLng] = existing[0].dest_coords
      return (
        Math.abs(sLat - v.lat) > 0.005 ||
        Math.abs(sLng - v.lng) > 0.005 ||
        Math.abs(dLat - sh.lat) > 0.005 ||
        Math.abs(dLng - sh.lng) > 0.005
      )
    }
    const runBatches = async () => {
      const missing = candidates.filter(isStaleRoute)
      const batchSize = 4
      for (let i = 0; i < missing.length; i += batchSize) {
        if (cancelled) break
        const slice = missing.slice(i, i + batchSize)
        await Promise.allSettled(slice.map((a) => loadRoadRouteForAlloc(a, routeMode, true)))
        if (i + batchSize < missing.length) {
          await new Promise((r) => window.setTimeout(r, 120))
        }
      }
    }
    const t = window.setTimeout(() => {
      void runBatches()
    }, 80)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage, syncPlan?.scenario_id, syncPlan?.allocations.length, evacMapState, authUser?.role, authUser?.state, routeMode])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCycloneStatus()
      void loadSynchronizedPlan()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [loadCycloneStatus, loadSynchronizedPlan])

  useEffect(() => {
    if (!authToken) return
    void fetchMeApi(authToken)
      .then((res) => setAuthUser(res.user))
      .catch(() => {
        saveStoredToken(null)
        setAuthToken(null)
        setAuthUser(null)
      })
  }, [authToken])

  // Respectful configurable auto-polling interval from backend IMD config
  useEffect(() => {
    if (!cycloneAutoPoll) return
    const intervalMs = Math.max(60, cycloneStatus?.poll_interval_seconds ?? 600) * 1000
    const timer = window.setInterval(() => {
      void loadCycloneStatus({ force: false })
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [cycloneAutoPoll, cycloneStatus?.poll_interval_seconds, loadCycloneStatus])

  // Live cross-authority sync pulse: keeps ADMIN and State/District/Field authorities synchronized
  const triggerPulseCheck = useCallback(async () => {
    if (!authToken || !authUser) return
    try {
      const pulse = await fetchSyncPulseApi(authToken)
      setSyncPulse(pulse)
      if (
        lastEventVersionRef.current !== null &&
        pulse.event_version !== lastEventVersionRef.current
      ) {
        lastEventVersionRef.current = pulse.event_version
        setSyncSignal((s) => s + 1)
        void loadSynchronizedPlan()
        void loadCycloneStatus({ force: false })
      } else if (lastEventVersionRef.current === null) {
        lastEventVersionRef.current = pulse.event_version
      }
    } catch {
      // Transient network hiccup; keep last known pulse state
    }
  }, [authToken, authUser, loadSynchronizedPlan, loadCycloneStatus])

  useEffect(() => {
    if (!authToken || !authUser) return
    const initTimer = window.setTimeout(() => {
      void triggerPulseCheck()
    }, 150)
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void triggerPulseCheck()
      }
    }, 8000)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void triggerPulseCheck()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearTimeout(initTimer)
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [authToken, authUser, triggerPulseCheck])

  // Re-run unified decision-support engine whenever scenario inputs or shelter capacities change
  const recompute = useCallback(async () => {
    setOptimizing(true)
    const params = {
      closed_road_ids: closedRoadIds,
      flooded_road_ids: floodedRoadIds,
      shelter_capacity_overrides: capacityOverrides,
      village_demand_overrides: villageOverrides,
      village_risk_overrides: villageRiskOverrides,
      demand_multiplier: demandMultiplier,
      prefer_solver: solverPref,
      risk_weight: riskWeight,
    }
    try {
      const ds = await fetchDecisionSupportPlan({
        ...params,
        duration_days: durationDays,
        buffer_pct: bufferPct,
        previous_plan: previousPlanRef.current,
      })
      setPlan(ds.plan)
      setRelief(ds.relief)
      setCompletionMetrics(ds.completion)
      setReliefDispatches(ds.relief_dispatch.recommended_dispatches)
      setRecommendations(ds.recommendations)
      setChangeExplanation(ds.change_explanation)
      setBackendOnline(true)
      pushActivity(
        'optimization',
        `Generated plan via ${ds.plan.solver_used}`,
        `${formatNumber(ds.plan.total_assigned)}/${formatNumber(ds.plan.total_evac_target)} assigned · ${ds.plan.avg_travel_min}m avg · ${ds.completion.estimated_completion_min}m completion`,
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
      setCompletionMetrics(null)
      setReliefDispatches([])
      setRecommendations([])
      setChangeExplanation(null)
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
    villageRiskOverrides,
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
    previousPlanRef.current = plan
    setPreviousPlan(plan)
    setPlanStatus('revised')
    setActiveScenarioId(sc.id)
    setClosedRoadIds(sc.closed_road_ids)
    setFloodedRoadIds(sc.flooded_road_ids)
    setUnavailableShelterIds([])
    setCapacityOverrides({})
    setVillageOverrides({})
    setVillageRiskOverrides({})
    setDemandMultiplier(sc.demand_multiplier)
    setRegion((prev) => ({ ...prev, villages: initialVillagesRef.current }))
    setSelectedRouteId(null)
    pushActivity(
      'simulation',
      `Scenario: ${sc.name}`,
      `${sc.closed_road_ids.length} closed, ${sc.flooded_road_ids.length} flooded, ${sc.demand_multiplier}× demand`,
    )
  }

  const handleResetRoads = () => {
    previousPlanRef.current = plan
    setPreviousPlan(plan)
    setPlanStatus('draft')
    setActiveScenarioId('baseline')
    setClosedRoadIds([])
    setFloodedRoadIds([])
    setUnavailableShelterIds([])
    setCapacityOverrides({})
    setVillageOverrides({})
    setVillageRiskOverrides({})
    setDemandMultiplier(1.0)
    setRiskWeight(1.0)
    setRegion((prev) => ({ ...prev, villages: initialVillagesRef.current }))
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
    previousPlanRef.current = plan
    setPreviousPlan(plan)
    setPlanStatus('revised')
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
      setVillageRiskOverrides((prev) => {
        const next = { ...prev }
        for (const c of config.villageRiskChanges) {
          next[c.id] = c.vulnerability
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
    if (patch.vulnerability) {
      setVillageRiskOverrides((prev) => ({ ...prev, [id]: patch.vulnerability! }))
    }
    setPlanStatus('revised')
    const name = region.villages.find((v) => v.id === id)?.name ?? id
    pushActivity('village', `Updated village: ${name}`, Object.keys(patch).join(', '))
  }

  const handleGenerateOptimizedPlan = async () => {
    previousPlanRef.current = plan
    setPreviousPlan(plan)
    await recompute()
    setPlanStatus('draft')
    setSaveToast('Optimized evacuation, route & relief plan generated')
    setTimeout(() => setSaveToast(null), 2800)
  }

  const handleApprovePlan = () => {
    setPlanStatus('approved')
    const scopeLabel = authUser?.jurisdiction_label ?? (evacMapState !== 'ALL' ? evacMapState : 'All 28 States & 8 UTs')
    const assignedCount = syncPlan?.summary.assigned_evacuees ?? plan.total_assigned
    pushActivity('snapshot', 'Plan approved by officer', `${scopeLabel} · ${formatNumber(assignedCount)} evacuees.`)
    setSaveToast(`Evacuation plan approved for ${scopeLabel}.`)
    window.setTimeout(() => setSaveToast(null), 2800)
  }

  const handleRunBenchmark = async () => {
    setBenchmarkLoading(true)
    try {
      const res = await fetchThreeWayBenchmark({
        closed_road_ids: closedRoadIds,
        flooded_road_ids: floodedRoadIds,
        shelter_capacity_overrides: capacityOverrides,
        village_demand_overrides: villageOverrides,
        village_risk_overrides: villageRiskOverrides,
        demand_multiplier: demandMultiplier,
        prefer_solver: solverPref,
        risk_weight: riskWeight,
        shots: 512,
        layers: 2,
      })
      setBenchmarkResult(res)
      pushActivity('quantum', '3-Way benchmark complete', `Greedy vs MCF (${res.cost_savings_vs_greedy_pct}% savings) vs Qiskit QAOA.`)
    } finally {
      setBenchmarkLoading(false)
    }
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
    try {
      const scopeLabel =
        authUser && authUser.role !== 'SUPER_ADMIN' && authUser.state
          ? authUser.district
            ? `${authUser.district}, ${authUser.state}`
            : authUser.state
          : evacMapState !== 'ALL'
            ? evacMapState
            : 'All 28 States & 8 UTs'
      const snapName = syncPlan
        ? `${scopeLabel} — ${syncPlan.scenario_name}`
        : `${scopeLabel} — ${activeScenarioName}`
      const effectivePlan: OptimizationPlan = syncPlan
        ? {
            ...plan,
            total_evac_target: syncPlan.summary.estimated_evacuees,
            total_assigned: syncPlan.summary.assigned_evacuees,
            total_unassigned: syncPlan.summary.unassigned_evacuees,
          }
        : plan
      const res = await saveSnapshotRun(snapName, demandMultiplier, effectivePlan, relief)
      setRunStorage(res.storage)
      setSavedRuns((prev) => [res.record, ...prev].slice(0, 12))
      pushActivity(
        'snapshot',
        `Snapshot saved (${res.storage})`,
        `${snapName} · ${formatNumber(effectivePlan.total_assigned)} assigned`,
      )
      setSaveToast(
        res.storage === 'supabase'
          ? `Saved "${snapName}" to Supabase PostgreSQL.`
          : `Saved "${snapName}" locally (Supabase is read-only in demo mode).`,
      )
    } catch (err) {
      setSaveToast(
        `Unable to save snapshot: ${err instanceof Error ? err.message : 'Unexpected error'}`,
      )
    } finally {
      window.setTimeout(() => setSaveToast(null), 3500)
    }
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

  const handleSignedIn = useCallback((tok: string, usr: AuthUser) => {
    lastEventVersionRef.current = null
    setSyncPulse(null)
    // Clear previous session's data immediately so zero cross-authority data ever flashes
    setSyncPlan(null)
    setNationalSummary(null)
    setNationalMapData(null)
    setCycloneStatus(null)
    setStateBoundaries(null)
    setDistrictBoundaries(null)
    setRoadRoutesMap({})
    setSelectedIndiaRouteKey(null)
    saveStoredToken(tok)
    setAuthToken(tok)
    setAuthUser(usr)
    if (usr.default_scenario) {
      setSelectedCycloneScenario(usr.default_scenario)
      setCycloneHourOffset(null)
    }
    if (usr.state) {
      setEvacMapState(usr.state)
    } else {
      setEvacMapState('ALL')
    }
    if (usr.role === 'FIELD_OFFICER') {
      setActivePage('access')
    } else {
      setActivePage('dashboard')
    }
  }, [])

  const handleSignOut = useCallback(() => {
    if (authToken) void logoutApi(authToken).catch(() => {})
    lastEventVersionRef.current = null
    setSyncPulse(null)
    setSyncPlan(null)
    setNationalSummary(null)
    setNationalMapData(null)
    setCycloneStatus(null)
    setStateBoundaries(null)
    setDistrictBoundaries(null)
    setRoadRoutesMap({})
    setSelectedIndiaRouteKey(null)
    saveStoredToken(null)
    setAuthToken(null)
    setAuthUser(null)
  }, [authToken])

  const visibleNavSections = useMemo(() => {
    const role = authUser?.role ?? 'SUPER_ADMIN'
    return NAV_SECTIONS.map((sec) => ({
      ...sec,
      items: sec.items.filter((item) => {
        if (role === 'SUPER_ADMIN') return true
        if (role === 'STATE_AUTHORITY') {
          return item.id !== 'quantum'
        }
        if (role === 'DISTRICT_AUTHORITY') {
          return ['dashboard', 'map', 'villages', 'shelters', 'relief', 'optimization', 'reports', 'access'].includes(item.id)
        }
        // FIELD_OFFICER
        return ['access', 'shelters', 'relief'].includes(item.id)
      }),
    })).filter((sec) => sec.items.length > 0)
  }, [authUser?.role])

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
            <div className="text-[10px] text-sky-400 font-medium truncate max-w-[140px]">
              {authUser?.role === 'SUPER_ADMIN'
                ? 'National Command · 28 States · 8 UTs'
                : authUser?.district
                  ? `${authUser.district} Command`
                  : authUser?.state
                    ? `${authUser.state} Command`
                    : 'Command Center'}
            </div>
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
        {visibleNavSections.map((sec) => (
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
                    <span className="truncate flex-1 text-left">{item.label}</span>
                    {item.id === 'access' &&
                      authUser &&
                      authUser.role !== 'FIELD_OFFICER' &&
                      (syncPulse?.pending_summary?.total_pending ?? 0) > 0 && (
                        <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 tabular-nums">
                          {syncPulse?.pending_summary.total_pending}
                        </span>
                      )}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Logged-in User Profile + Storm Status Card */}
      <div className="border-t border-slate-800/80 p-3 space-y-2">
        {authUser && (
          <div className="rounded-xl border border-sky-500/30 bg-slate-900/90 p-2.5 text-[11px] space-y-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="font-semibold text-white truncate">{authUser.name}</span>
              <Badge variant="default" className="text-[8px] shrink-0">
                {authUser.role === 'SUPER_ADMIN' ? 'ADMIN' : authUser.role.replaceAll('_', ' ')}
              </Badge>
            </div>
            <div className="text-[10px] text-sky-300 truncate">{authUser.jurisdiction_label}</div>
            <Button variant="outline" size="sm" className="w-full h-7 text-[10px]" onClick={handleSignOut}>
              <LogOut className="h-3 w-3" /> Logout
            </Button>
          </div>
        )}
        <div className="rounded-xl border border-amber-500/30 bg-slate-900/80 p-2.5 text-[11px]">
          <div className="flex items-center justify-between gap-1 mb-1">
            <span className="inline-flex items-center gap-1 font-semibold text-amber-300 truncate">
              <Wind className="h-3 w-3 shrink-0" />{' '}
              {(() => {
                const rawName = (cycloneStatus?.cyclone_name ?? syncPlan?.scenario_name ?? 'Active Cyclone').split(' (')[0]
                const scopedSt = authUser && authUser.role !== 'SUPER_ADMIN' ? authUser.state : evacMapState !== 'ALL' ? evacMapState : null
                if (scopedSt && scopedSt.toLowerCase() !== 'karnataka' && /karavali/i.test(rawName)) {
                  return `${scopedSt} Cyclone`
                }
                return rawName
              })()}
            </span>
            <span className="font-mono text-[10px] text-red-400 shrink-0">
              {cycloneStatus?.landfall?.eta_label ? `ETA ${cycloneStatus.landfall.eta_label}` : 'Monitoring'}
            </span>
          </div>
          <div className="text-[10px] text-slate-400">
            {cycloneStatus?.current_position.wind_kmh ?? 0} km/h · {cycloneStatus?.movement.direction_compass ?? '—'} ·{' '}
            {cycloneStatus?.current_position.pressure_hpa || '—'} hPa
          </div>
        </div>
      </div>
    </div>
  )

  if (!authUser || !authToken) {
    return <LoginScreen onSignedIn={handleSignedIn} />
  }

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
                <span className="font-semibold text-slate-200">
                  {authUser.role === 'SUPER_ADMIN'
                    ? 'India — 28 States & 8 UTs'
                    : authUser.district
                      ? `${authUser.district}, ${authUser.state}`
                      : authUser.state ?? region.meta.name}
                </span>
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
              {syncPulse && (
                <Badge
                  variant="default"
                  className="hidden xl:inline-flex font-mono text-[10px]"
                  title={syncPulse.last_event_note || 'Cross-authority live sync active'}
                >
                  <RefreshCw className="h-2.5 w-2.5 text-sky-300" />
                  Live Sync · v{syncPulse.event_version}
                </Badge>
              )}
              <Badge
                variant={
                  isSupabaseConfigured && health?.database?.supabase_write_configured
                    ? 'success'
                    : isSupabaseConfigured
                      ? 'warning'
                      : 'secondary'
                }
                className="hidden sm:inline-flex"
              >
                <Database className="h-2.5 w-2.5" />
                {isSupabaseConfigured
                  ? health?.database?.supabase_write_configured
                    ? 'Supabase'
                    : 'Supabase (RO)'
                  : 'Local'}
              </Badge>
              <Button
                size="sm"
                onClick={() => {
                  void loadCycloneStatus({ force: true })
                  void loadSynchronizedPlan()
                  void handleGenerateOptimizedPlan()
                }}
                disabled={syncLoading || optimizing}
                className="hidden md:inline-flex font-semibold"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncLoading ? 'animate-spin' : ''}`} />
                UPDATE DISASTER PLAN
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('access')}
              >
                <Shield className="h-3.5 w-3.5 text-sky-400" />
                {authUser.role === 'SUPER_ADMIN' ? 'ADMIN' : authUser.role.replaceAll('_', ' ')}
                {authUser.district ? ` · ${authUser.district}` : authUser.state ? ` · ${authUser.state}` : ''}
              </Button>
              <Button variant="outline" size="sm" onClick={handleSignOut}>
                <LogOut className="h-3.5 w-3.5" /> Logout
              </Button>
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
              cycloneStatus={cycloneStatus}
              syncPlan={syncPlan}
              stateBoundaries={stateBoundaries}
              districtBoundaries={districtBoundaries}
              authUser={authUser}
              nationalSummary={authUser.role === 'SUPER_ADMIN' ? nationalSummary : null}
              nationalMapData={authUser.role === 'SUPER_ADMIN' ? nationalMapData : null}
              roadRoutesMap={roadRoutesMap}
              selectedIndiaRouteKey={selectedIndiaRouteKey}
              onSelectIndiaRouteKey={(key) => {
                setSelectedIndiaRouteKey(key)
                setSelectedRouteOptionIdx(0)
              }}
              recommendations={recommendations}
              completionMetrics={completionMetrics}
              optimizing={optimizing || syncLoading}
              onGeneratePlan={() => {
                void loadSynchronizedPlan()
                void handleGenerateOptimizedPlan()
                navigate('optimization')
              }}
              onCycleRoadStatus={handleCycleRoadStatus}
              onSelectRoute={setSelectedRouteId}
              onNavigate={navigate}
            />
          )}

          {activePage === 'cyclone' && (
            <IndiaCyclonePage
              status={cycloneStatus}
              syncPlan={syncPlan}
              scenarios={cycloneScenarios}
              stateBoundaries={stateBoundaries}
              districtBoundaries={districtBoundaries}
              selectedScenarioId={selectedCycloneScenario}
              compareScenarioId={compareCycloneScenario}
              activeHourOffset={cycloneHourOffset}
              autoPollEnabled={cycloneAutoPoll}
              loading={cycloneLoading}
              error={cycloneError}
              authUser={authUser}
              nationalMapData={authUser.role === 'SUPER_ADMIN' ? nationalMapData : null}
              roadRoutesMap={roadRoutesMap}
              selectedIndiaRouteKey={selectedIndiaRouteKey}
              onSelectIndiaRouteKey={(key) => {
                setSelectedIndiaRouteKey(key)
                setSelectedRouteOptionIdx(0)
              }}
              onSelectScenario={(id) => {
                setSelectedCycloneScenario(id)
                setCycloneHourOffset(null)
              }}
              onSelectCompare={setCompareCycloneScenario}
              onHourOffsetChange={setCycloneHourOffset}
              onToggleAutoPoll={() => setCycloneAutoPoll((v) => !v)}
              onRefresh={() => void loadCycloneStatus({ force: true })}
              onApplyRecommendedDemand={(mult) => {
                setDemandMultiplier(mult)
                pushActivity(
                  'simulation',
                  'Applied cyclone surge recommendation',
                  `Loaded ${mult}× demand multiplier for review in Evacuation Optimizer.`,
                )
                navigate('optimization')
              }}
            />
          )}

          {activePage === 'map' && (() => {
            const isSuperAdmin = authUser.role === 'SUPER_ADMIN'
            const canSeeMangaluru = isSuperAdmin || (authUser.state ?? '').toLowerCase() === 'karnataka'
            const effectiveMapMode = canSeeMangaluru ? mapViewMode : 'india'
            const effectiveStateFilter = isSuperAdmin ? evacMapState : (authUser.state ?? evacMapState)
            const filteredAllocations = (syncPlan?.allocations ?? []).filter(
              (a) => effectiveStateFilter === 'ALL' || a.state.toLowerCase() === effectiveStateFilter.toLowerCase(),
            )
            const filteredShelters = (syncPlan?.shelters ?? []).filter(
              (s) => effectiveStateFilter === 'ALL' || s.state.toLowerCase() === effectiveStateFilter.toLowerCase(),
            )
            const scopedUnassigned = filteredShelters.reduce((acc, s) => acc + (s.capacity_shortage ?? 0), 0)

            return (
              <div className="space-y-2.5">
                {/* 10-State Evacuation Map Controls Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/90 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 mr-1">
                      <button
                        type="button"
                        onClick={() => setMapViewMode('india')}
                        className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          effectiveMapMode === 'india' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {isSuperAdmin ? 'All-India Evacuation Map' : `${effectiveStateFilter} Evacuation Map`}
                      </button>
                      {canSeeMangaluru && (
                        <button
                          type="button"
                          onClick={() => setMapViewMode('mangaluru')}
                          className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            effectiveMapMode === 'mangaluru' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Coastal Street Detail
                        </button>
                      )}
                    </div>

                    {effectiveMapMode === 'india' && (
                      isSuperAdmin ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEvacMapState('ALL')
                              setSelectedIndiaRouteKey(null)
                            }}
                            className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                              effectiveStateFilter === 'ALL'
                                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                            }`}
                          >
                            All 36 States &amp; UTs
                          </button>
                          <select
                            value={effectiveStateFilter}
                            onChange={(e) => {
                              const st = e.target.value
                              setEvacMapState(st)
                              setSelectedIndiaRouteKey(null)
                              const match = STATE_EVAC_SCENARIOS.find((x) => x.state === st)
                              if (match) {
                                setSelectedCycloneScenario(match.scenarioId)
                                setCycloneHourOffset(null)
                              }
                            }}
                            className="h-6 rounded-md border border-slate-700 bg-slate-900 px-1.5 text-[10px] text-slate-100"
                            aria-label="Select any of the 28 States or 8 UTs"
                          >
                            <option value="ALL">All 36 States &amp; UTs</option>
                            {ALL_CORRIDOR_STATES.map((st) => (
                              <option key={st} value={st}>{st}</option>
                            ))}
                          </select>
                          {STATE_EVAC_SCENARIOS.map((item) => {
                            const active = effectiveStateFilter === item.state
                            return (
                              <button
                                key={item.state}
                                type="button"
                                onClick={() => {
                                  setEvacMapState(item.state)
                                  setSelectedCycloneScenario(item.scenarioId)
                                  setCycloneHourOffset(null)
                                  setSelectedIndiaRouteKey(null)
                                }}
                                className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                                  active
                                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                                    : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                                }`}
                              >
                                {item.label}
                              </button>
                            )
                          })}
                          <button
                            type="button"
                            onClick={() => {
                              setEvacMapState('ALL')
                              setSelectedCycloneScenario('multi_state_east_coast')
                              setCycloneHourOffset(null)
                              setSelectedIndiaRouteKey(null)
                            }}
                            className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                              selectedCycloneScenario === 'multi_state_east_coast' && effectiveStateFilter === 'ALL'
                                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                            }`}
                          >
                            Multi-State
                          </button>
                        </>
                      ) : (
                        <Badge variant="warning" className="text-[10px]">
                          Scoped: {effectiveStateFilter}
                        </Badge>
                      )
                    )}
                  </div>
                  {mapViewMode === 'india' && (
                    <Badge variant="secondary" className="text-[10px] font-mono">
                      Demo · {filteredAllocations.length} routes · {filteredShelters.length} shelters
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 xl:grid-cols-12" style={{ minHeight: 'calc(100vh - 156px)' }}>
                  <div className="xl:col-span-8 min-h-[520px] xl:min-h-[calc(100vh-160px)]">
                    {effectiveMapMode === 'india' ? (
                      cycloneStatus ? (
                        <IndiaCycloneMap
                          status={cycloneStatus}
                          syncPlan={syncPlan}
                          stateBoundaries={stateBoundaries}
                          districtBoundaries={districtBoundaries}
                          minHeight="calc(100vh - 162px)"
                          evacuationMode
                          focusState={effectiveStateFilter}
                          selectedRouteKey={selectedIndiaRouteKey}
                          onSelectRouteKey={(key) => {
                            setSelectedIndiaRouteKey(key)
                            setSelectedRouteOptionIdx(0)
                          }}
                          roadRoutesMap={roadRoutesMap}
                          selectedRouteOptionIdx={selectedRouteOptionIdx}
                          fitRouteTrigger={fitRouteTrigger}
                          nationalMapData={authUser.role === 'SUPER_ADMIN' ? nationalMapData : null}
                        />
                      ) : (
                        <Card className="h-[520px] flex items-center justify-center text-xs text-slate-400">
                          Loading all-India evacuation map (28 States &amp; 8 UTs)...
                        </Card>
                      )
                    ) : (
                      <EvacuationMap
                        region={region}
                        plan={plan}
                        closedRoadIds={closedRoadIds}
                        floodedRoadIds={floodedRoadIds}
                        selectedRouteId={selectedRouteId}
                        onCycleRoadStatus={handleCycleRoadStatus}
                        onSelectRoute={setSelectedRouteId}
                        minHeight="calc(100vh - 162px)"
                      />
                    )}
                  </div>

                  <Card className="xl:col-span-4 flex flex-col max-h-[calc(100vh-160px)]">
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

                        {effectiveMapMode === 'mangaluru' ? (
                          <>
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
                              {plan.shelter_utilization.map((su) => {
                                const bed = getBedStatus({ totalBeds: su.capacity, occupiedBeds: su.total_occupancy })
                                return (
                                  <div
                                    key={su.shelter_id}
                                    className="rounded-lg border border-slate-800 bg-slate-950/50 p-2.5"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100 truncate">
                                        <span className={`h-2 w-2 shrink-0 rounded-full ${bed.dotClass}`} title={bed.label} />
                                        <span className="truncate">{su.shelter_name}</span>
                                      </span>
                                      <span className="font-mono text-[11px] font-bold text-slate-200">
                                        {bed.status === 'UNAVAILABLE' ? 'OFF' : `${bed.occupancyPct}%`}
                                      </span>
                                    </div>
                                    <Progress
                                      value={bed.occupancyPct}
                                      className="my-1.5"
                                      indicatorClassName={bed.barClass}
                                    />
                                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                                      <span>{formatNumber(bed.occupiedBeds)} / {formatNumber(bed.totalBeds)}</span>
                                      <span className={`font-mono ${bed.availableBeds === 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                                        {formatNumber(bed.availableBeds)} avail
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
                          </>
                        ) : (
                          <>
                            <TabsContent value="routes" className="flex-1 overflow-y-auto pr-1 space-y-2">
                              {/* Safest vs Shortest Mode Toggle + Fit Route */}
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 flex-1">
                                  <button
                                    type="button"
                                    onClick={() => setRouteMode('safest')}
                                    className={`cursor-pointer flex-1 rounded-md px-2 py-1 text-[10px] font-semibold transition-colors ${
                                      routeMode === 'safest' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                                    }`}
                                  >
                                    Safest Route
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRouteMode('shortest')}
                                    className={`cursor-pointer flex-1 rounded-md px-2 py-1 text-[10px] font-semibold transition-colors ${
                                      routeMode === 'shortest' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                                    }`}
                                  >
                                    Shortest Route
                                  </button>
                                </div>
                                {selectedIndiaRouteKey && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-[10px] shrink-0"
                                    onClick={() => setFitRouteTrigger((n) => n + 1)}
                                  >
                                    Fit Route
                                  </Button>
                                )}
                              </div>

                              {routingLoading && (
                                <div className="rounded border border-sky-500/35 bg-sky-950/25 px-2.5 py-1.5 text-[10px] text-sky-200 flex items-center gap-1.5">
                                  <RefreshCw className="h-3 w-3 animate-spin" /> Calculating real OpenStreetMap road routes (OSRM)...
                                </div>
                              )}
                              {routingError && (
                                <div className="rounded border border-red-500/45 bg-red-950/35 px-2.5 py-1.5 text-[10px] text-red-200 flex items-center justify-between gap-2">
                                  <span>{routingError}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const a = filteredAllocations.find((x) => `${x.village_id}->${x.shelter_id}` === selectedIndiaRouteKey)
                                      if (a) void loadRoadRouteForAlloc(a, routeMode, false)
                                    }}
                                    className="cursor-pointer underline font-semibold shrink-0"
                                  >
                                    Retry
                                  </button>
                                </div>
                              )}
                              {routingReplanNote && (
                                <div className="rounded border border-amber-500/40 bg-amber-950/25 px-2.5 py-1.5 text-[10px] text-amber-200">
                                  {routingReplanNote}
                                </div>
                              )}

                              {/* Route 1 / 2 / 3 Alternatives for Selected Village -> Shelter */}
                              {selectedIndiaRouteKey && roadRoutesMap[selectedIndiaRouteKey]?.length > 0 && (
                                <div className="rounded-lg border border-sky-500/40 bg-sky-950/20 p-2 space-y-1.5">
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                                    OpenStreetMap Road Route Options ({roadRoutesMap[selectedIndiaRouteKey].length})
                                  </div>
                                  {roadRoutesMap[selectedIndiaRouteKey].map((opt, idx) => {
                                    const active = idx === selectedRouteOptionIdx
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        disabled={opt.is_blocked}
                                        onClick={() => {
                                          setSelectedRouteOptionIdx(idx)
                                          setFitRouteTrigger((n) => n + 1)
                                        }}
                                        className={`w-full rounded border px-2 py-1.5 text-left text-[10px] transition-colors ${
                                          opt.is_blocked
                                            ? 'border-red-500/40 bg-red-950/30 opacity-60 cursor-not-allowed'
                                            : active
                                              ? 'cursor-pointer border-sky-400 bg-sky-500/20 text-white'
                                              : 'cursor-pointer border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-1 font-semibold">
                                          <span>{opt.rank_label}</span>
                                          <Badge
                                            variant={opt.is_blocked ? 'destructive' : opt.hazard_level === 'HIGH' ? 'warning' : 'success'}
                                            className="text-[8px]"
                                          >
                                            {opt.road_status}
                                          </Badge>
                                        </div>
                                        <div className="font-mono text-slate-300 mt-0.5">
                                          {opt.distance_km} km · {opt.travel_min} min · {opt.segment_count} road pts · Hazard {opt.hazard_level}
                                        </div>
                                        <div className="text-[9px] text-slate-400 mt-0.5">{opt.reason}</div>
                                      </button>
                                    )
                                  })}
                                </div>
                              )}

                              {scopedUnassigned > 0 && (
                                <div className="rounded-lg border border-red-500/45 bg-red-950/35 p-2.5 text-[11px] text-red-200">
                                  <div className="font-semibold flex items-center gap-1">
                                    <AlertTriangle className="h-3.5 w-3.5" /> Capacity Shortage Detected
                                  </div>
                                  <div className="text-[10px] mt-0.5">
                                    {formatNumber(scopedUnassigned)} evacuees awaiting additional shelter capacity in {effectiveStateFilter === 'ALL' ? 'exposed states' : effectiveStateFilter}.
                                  </div>
                                </div>
                              )}
                              {filteredAllocations.length === 0 ? (
                                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-center text-xs text-slate-400">
                                  No active evacuation routes for <strong>{effectiveStateFilter === 'ALL' ? 'this scenario' : effectiveStateFilter}</strong>.
                                </div>
                              ) : (
                                filteredAllocations.map((alloc) => {
                                  const routeKey = `${alloc.village_id}->${alloc.shelter_id}`
                                  const active = selectedIndiaRouteKey === routeKey
                                  const roadOpts = roadRoutesMap[routeKey]
                                  const recRoad = roadOpts?.[0]
                                  return (
                                    <button
                                      key={routeKey}
                                      type="button"
                                      onClick={() => {
                                        if (active) {
                                          setSelectedIndiaRouteKey(null)
                                        } else {
                                          setSelectedIndiaRouteKey(routeKey)
                                          setSelectedRouteOptionIdx(0)
                                          setFitRouteTrigger((n) => n + 1)
                                        }
                                      }}
                                      className={`w-full cursor-pointer rounded-lg border p-2.5 text-left transition-colors ${
                                        active
                                          ? 'border-sky-500 bg-sky-500/15'
                                          : 'border-slate-800 bg-slate-950/50 hover:border-slate-700 hover:bg-slate-900'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-semibold text-slate-100 truncate">
                                          {alloc.village_name} → {alloc.shelter_name}
                                        </span>
                                        <span className="shrink-0 font-mono text-xs font-bold text-sky-300">
                                          {formatNumber(alloc.assigned_evacuees)}
                                        </span>
                                      </div>
                                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                                        <span>{alloc.district}</span>
                                        <span>·</span>
                                        <span className="font-mono">{recRoad ? `${recRoad.distance_km} km` : `~${alloc.distance_km ?? '?'} km`}</span>
                                        <span>·</span>
                                        <span className="font-mono">{recRoad ? `${recRoad.travel_min} min` : `~${alloc.travel_min ?? '?'} min`}</span>
                                        {recRoad && (
                                          <Badge variant="success" className="text-[8px] py-0">OSRM</Badge>
                                        )}
                                      </div>
                                    </button>
                                  )
                                })
                              )}
                            </TabsContent>

                            <TabsContent value="shelters" className="flex-1 overflow-y-auto pr-1 space-y-2">
                              {filteredShelters.length === 0 ? (
                                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-center text-xs text-slate-400">
                                  No recommended shelters for this selection (LOW risk baseline).
                                </div>
                              ) : (
                                filteredShelters.map((sh) => {
                                  const bed = getBedStatus({
                                    totalBeds: sh.total_beds ?? sh.capacity,
                                    occupiedBeds: sh.occupied_beds ?? sh.assigned_occupancy,
                                    operationalStatus: sh.operational_status,
                                  })
                                  return (
                                    <div
                                      key={sh.id}
                                      className="rounded-lg border border-slate-800 bg-slate-950/50 p-2.5"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100 truncate">
                                          <span className={`h-2 w-2 shrink-0 rounded-full ${bed.dotClass}`} title={bed.label} />
                                          <span className="truncate">{sh.name}</span>
                                        </span>
                                        <span className="font-mono text-[11px] font-bold text-slate-200">
                                          {bed.status === 'UNAVAILABLE' ? 'OFF' : `${bed.occupancyPct}%`}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-slate-500 mb-1">
                                        {sh.district}, {sh.state} · {bed.label}
                                      </div>
                                      <Progress
                                        value={bed.occupancyPct}
                                        className="my-1.5"
                                        indicatorClassName={bed.barClass}
                                      />
                                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                                        <span>{formatNumber(bed.occupiedBeds)} / {formatNumber(bed.totalBeds)}</span>
                                        {sh.capacity_shortage > 0 ? (
                                          <span className="font-mono text-red-400">Short {formatNumber(sh.capacity_shortage)}</span>
                                        ) : (
                                          <span className={`font-mono ${bed.availableBeds === 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                                            {formatNumber(bed.availableBeds)} avail
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  )
                                })
                              )}
                            </TabsContent>

                            <TabsContent value="simulate" className="flex-1 overflow-y-auto pr-1 space-y-3 text-xs">
                              <div className="space-y-1.5">
                                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Active Cyclone Scenario (Demo)
                                </label>
                                <select
                                  value={selectedCycloneScenario}
                                  onChange={(e) => {
                                    setSelectedCycloneScenario(e.target.value)
                                    setCycloneHourOffset(null)
                                    setSelectedIndiaRouteKey(null)
                                  }}
                                  className="w-full h-9 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                                >
                                  {cycloneScenarios.map((sc) => (
                                    <option key={sc.id} value={sc.id}>
                                      {sc.name} ({sc.basin})
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <Button
                                size="sm"
                                className="w-full"
                                disabled={syncLoading}
                                onClick={() => {
                                  void loadCycloneStatus({ force: true })
                                  void loadSynchronizedPlan()
                                }}
                              >
                                <RefreshCw className={`h-3.5 w-3.5 ${syncLoading ? 'animate-spin' : ''}`} />
                                Recalculate 10-State Plan
                              </Button>
                              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-[11px] text-slate-300 space-y-1">
                                <div className="font-semibold text-white">Scenario Summary (Synthetic Demo)</div>
                                <div>Scenario: <span className="text-sky-300">{syncPlan?.scenario_name ?? selectedCycloneScenario}</span></div>
                                <div>Affected States: <strong>{syncPlan?.summary.affected_states_count ?? 0}</strong></div>
                                <div>Exposed Districts: <strong>{syncPlan?.summary.affected_districts_count ?? 0}</strong></div>
                                <div>Assigned Evacuees: <strong>{formatNumber(syncPlan?.summary.assigned_evacuees ?? 0)}</strong></div>
                              </div>
                              <Button
                                variant="outline"
                                size="sm"
                                className="w-full"
                                onClick={() => setMapViewMode('mangaluru')}
                              >
                                Open Road-Closure Simulator
                              </Button>
                            </TabsContent>
                          </>
                        )}
                      </Tabs>
                    </CardContent>
                  </Card>
                </div>

                <InterStateAccessPanel
                  token={authToken}
                  user={authUser}
                  activeScenarioId={selectedCycloneScenario}
                  defaultSettlement={syncPlan?.villages?.[0]?.name ?? ''}
                  defaultEvacuees={Math.max(100, scopedUnassigned || 500)}
                  syncSignal={syncSignal}
                  onDataMutated={() => void triggerPulseCheck()}
                />
              </div>
            )
          })()}

          {activePage === 'villages' && (
            <VillageManagementPage
              villages={region.villages}
              plan={plan}
              syncPlan={syncPlan}
              authToken={authToken}
              authUser={authUser}
              onSyncPlanUpdated={(next) => setSyncPlan(next)}
              onUpdateVillage={handleUpdateVillage}
              onAddVillage={handleAddVillage}
              onDeleteVillage={handleDeleteVillage}
            />
          )}

          {activePage === 'shelters' && (
            <ShelterManagementPage
              shelters={region.shelters}
              plan={plan}
              syncPlan={syncPlan}
              capacityOverrides={capacityOverrides}
              authToken={authToken}
              authUser={authUser}
              onSyncPlanUpdated={(next) => setSyncPlan(next)}
              onUpdateCapacity={handleUpdateShelterCapacity}
              onToggleAmenity={handleToggleAmenity}
              onAddShelter={handleAddShelter}
              onResetOverrides={() => setCapacityOverrides({})}
            />
          )}

          {activePage === 'optimization' && (
            <OptimizationPage
              plan={plan}
              syncPlan={syncPlan}
              authUser={authUser}
              nationalSummary={authUser.role === 'SUPER_ADMIN' ? nationalSummary : null}
              demandMultiplier={demandMultiplier}
              riskWeight={riskWeight}
              solverPref={solverPref}
              optimizing={optimizing}
              recommendations={recommendations}
              completionMetrics={completionMetrics}
              reliefDispatches={reliefDispatches}
              planStatus={planStatus}
              benchmarkResult={benchmarkResult}
              benchmarkLoading={benchmarkLoading}
              onDemandChange={setDemandMultiplier}
              onRiskWeightChange={setRiskWeight}
              onSolverChange={setSolverPref}
              onRunNow={() => void handleGenerateOptimizedPlan()}
              onApprovePlan={handleApprovePlan}
              onRunBenchmark={() => void handleRunBenchmark()}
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
              syncPlan={syncPlan}
              authToken={authToken}
              authUser={authUser}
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
              changeExplanation={changeExplanation}
              recommendations={recommendations}
              activeScenarioId={activeScenarioId}
              closedRoadIds={closedRoadIds}
              floodedRoadIds={floodedRoadIds}
              unavailableShelterIds={unavailableShelterIds}
              capacityOverrides={capacityOverrides}
              selectedRouteId={selectedRouteId}
              demandMultiplier={demandMultiplier}
              optimizing={optimizing}
              authToken={authToken}
              authUser={authUser}
              nationalMapData={authUser.role === 'SUPER_ADMIN' ? nationalMapData : null}
              cycloneStatus={cycloneStatus}
              syncPlan={syncPlan}
              stateBoundaries={stateBoundaries}
              districtBoundaries={districtBoundaries}
              roadRoutesMap={roadRoutesMap}
              selectedIndiaRouteKey={selectedIndiaRouteKey}
              onSelectIndiaRouteKey={(key) => {
                setSelectedIndiaRouteKey(key)
                setSelectedRouteOptionIdx(0)
              }}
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
              syncPlan={syncPlan}
              authUser={authUser}
              nationalSummary={authUser.role === 'SUPER_ADMIN' ? nationalSummary : null}
              health={health}
              backendOnline={backendOnline}
              isSupabaseConfigured={isSupabaseConfigured}
              savedRuns={savedRuns}
              runStorage={runStorage}
              onSaveSnapshot={() => void handleSaveSnapshot()}
            />
          )}

          {activePage === 'access' && (
            <AccessControlPage
              token={authToken}
              user={authUser}
              activeScenarioId={selectedCycloneScenario}
              syncSignal={syncSignal}
              onDataMutated={() => void triggerPulseCheck()}
              onSignedIn={handleSignedIn}
              onSignOut={handleSignOut}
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
