import { useEffect, useMemo, useState } from 'react'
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
import { IndiaCycloneMap } from '@/components/IndiaCycloneMap'
import { RecommendationsPanel } from '@/components/RecommendationsPanel'
import {
  fetchNationalCollectionApi,
  type AuthUser,
  type NationalMapOverviewPayload,
  type NationalSettlementItem,
  type NationalShelterItem,
} from '@/lib/auth'
import { ALL_CORRIDOR_STATES, getPlaceCorridors } from '@/lib/placeCorridors'
import type { RoadRouteOption } from '@/lib/routing'
import type {
  CycloneStatusPayload,
  OptimizationPlan,
  OptimizationRecommendation,
  PlanChangeExplanation,
  RegionPayload,
  Scenario,
  SynchronizedPlanPayload,
  Vulnerability,
} from '@/lib/types'
import { formatNumber } from '@/lib/utils'

interface SimulationPageProps {
  region: RegionPayload
  plan: OptimizationPlan
  previousPlan: OptimizationPlan | null
  changeExplanation: PlanChangeExplanation | null
  recommendations: OptimizationRecommendation[]
  activeScenarioId: string
  closedRoadIds: string[]
  floodedRoadIds: string[]
  unavailableShelterIds: string[]
  capacityOverrides: Record<string, number>
  selectedRouteId: string | null
  demandMultiplier: number
  optimizing: boolean
  authToken?: string | null
  authUser?: AuthUser | null
  nationalMapData?: NationalMapOverviewPayload | null
  cycloneStatus?: CycloneStatusPayload | null
  syncPlan?: SynchronizedPlanPayload | null
  stateBoundaries?: GeoJSON.FeatureCollection | null
  districtBoundaries?: GeoJSON.FeatureCollection | null
  roadRoutesMap?: Record<string, RoadRouteOption[]>
  selectedIndiaRouteKey?: string | null
  onSelectIndiaRouteKey?: (key: string | null) => void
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
  changeExplanation,
  recommendations,
  activeScenarioId,
  closedRoadIds,
  floodedRoadIds,
  unavailableShelterIds,
  capacityOverrides,
  selectedRouteId,
  demandMultiplier,
  optimizing,
  authToken = null,
  authUser = null,
  nationalMapData = null,
  cycloneStatus = null,
  syncPlan = null,
  stateBoundaries = null,
  districtBoundaries = null,
  roadRoutesMap = {},
  selectedIndiaRouteKey = null,
  onSelectIndiaRouteKey,
  onApplyScenario,
  onCycleRoadStatus,
  onResetAll,
  onSelectRoute,
  onRunSimulation,
}: SimulationPageProps) {
  const isSuperAdmin = !authUser || authUser.role === 'SUPER_ADMIN'
  const isNonKarnatakaAuthority = Boolean(
    authUser && authUser.role !== 'SUPER_ADMIN' && (authUser.state ?? '').toLowerCase() !== 'karnataka',
  )
  const scopedState = !isSuperAdmin ? (authUser?.state ?? null) : null
  const scopedDistrict = !isSuperAdmin ? (authUser?.district ?? null) : null

  const [matrixStateFilter, setMatrixStateFilter] = useState<string>(isSuperAdmin ? 'ALL' : (scopedState ?? 'ALL'))
  const [matrixDistrictFilter, setMatrixDistrictFilter] = useState<string>(scopedDistrict ?? 'ALL')
  const [natShelters, setNatShelters] = useState<NationalShelterItem[]>([])
  const [natVillages, setNatVillages] = useState<NationalSettlementItem[]>([])

  // State/UT-specific highway, coastal & bridge corridors for ALL 28 States + 8 UTs.
  // Preserves Mangaluru OR-Tools street model when ADMIN explicitly picks 'LOCAL_MANGALURU'.
  const useLocalStreetModel = isSuperAdmin && matrixStateFilter === 'LOCAL_MANGALURU'
  const useNationalSimData = Boolean(isSuperAdmin && authToken && !useLocalStreetModel)

  useEffect(() => {
    if (!useNationalSimData || !authToken) return
    let active = true
    const stParam = matrixStateFilter !== 'ALL' ? matrixStateFilter : undefined
    void Promise.all([
      fetchNationalCollectionApi<NationalShelterItem>(authToken, 'shelters', { state: stParam, limit: 250 }),
      fetchNationalCollectionApi<NationalSettlementItem>(authToken, 'settlements', { state: stParam, limit: 250 }),
    ])
      .then(([shRes, vlRes]) => {
        if (!active) return
        setNatShelters(shRes.items)
        setNatVillages(vlRes.items)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [useNationalSimData, authToken, matrixStateFilter])

  const authorityRoads = useMemo(() => {
    if (useLocalStreetModel) {
      return region.roads.map((r) => ({
        ...r,
        state: 'Karnataka',
        district: 'Dakshina Kannada',
      }))
    }
    if (isSuperAdmin) {
      return getPlaceCorridors(matrixStateFilter === 'ALL' ? null : matrixStateFilter, null)
    }
    return getPlaceCorridors(scopedState, scopedDistrict)
  }, [useLocalStreetModel, isSuperAdmin, matrixStateFilter, scopedState, scopedDistrict, region.roads])

  const matrixAvailableDistricts = useMemo(
    () => Array.from(new Set(authorityRoads.map((r) => r.district).filter((x): x is string => Boolean(x)))).sort(),
    [authorityRoads],
  )

  const authorityShelters = useMemo(() => {
    if (useNationalSimData && natShelters.length > 0) {
      return natShelters.map((s) => ({
        id: s.id,
        name: `${s.name} — ${s.state}`,
        capacity: s.total_beds,
        occupied: s.occupied_beds,
        operationalStatus: s.operational_status,
      }))
    }
    if (!isNonKarnatakaAuthority) return region.shelters
    return (syncPlan?.shelters ?? [])
      .filter((s) => {
        if (scopedState && s.state.toLowerCase() !== scopedState.toLowerCase()) return false
        if (scopedDistrict && s.district.toLowerCase() !== scopedDistrict.toLowerCase()) return false
        return true
      })
      .map((s) => ({
        id: s.id,
        name: s.name,
        capacity: s.total_beds ?? s.capacity,
        occupied: s.occupied_beds ?? s.assigned_occupancy,
        operationalStatus: s.operational_status,
      }))
  }, [useNationalSimData, natShelters, isNonKarnatakaAuthority, scopedState, scopedDistrict, region.shelters, syncPlan?.shelters])

  const authorityVillages = useMemo(() => {
    if (useNationalSimData && natVillages.length > 0) {
      return natVillages.map((v) => ({
        id: v.id,
        name: `${v.name} — ${v.state}`,
        population: v.estimated_population,
        evac_target: v.evacuation_demand,
        vulnerability: (v.risk_level === 'VERY HIGH' ? 'critical' : v.risk_level.toLowerCase()) as Vulnerability,
      }))
    }
    if (!isNonKarnatakaAuthority) return region.villages
    return (syncPlan?.villages ?? [])
      .filter((v) => {
        if (scopedState && v.state.toLowerCase() !== scopedState.toLowerCase()) return false
        if (scopedDistrict && v.district.toLowerCase() !== scopedDistrict.toLowerCase()) return false
        return true
      })
      .map((v) => ({
        id: v.id,
        name: v.name,
        population: v.estimated_population,
        evac_target: v.estimated_evac_requirement,
        vulnerability: (v.risk_category ?? v.cyclone_exposure_level).toLowerCase() as Vulnerability,
      }))
  }, [useNationalSimData, natVillages, isNonKarnatakaAuthority, scopedState, scopedDistrict, region.villages, syncPlan?.villages])

  const placeSimLabel = isSuperAdmin
    ? matrixStateFilter === 'ALL'
      ? 'All 28 States & 8 UTs'
      : matrixStateFilter === 'LOCAL_MANGALURU'
        ? region.meta.name
        : matrixStateFilter
    : scopedDistrict
      ? `${scopedDistrict}, ${scopedState}`
      : (scopedState ?? 'Assigned Jurisdiction')

  const [roadFilter, setRoadFilter] = useState<'all' | 'bridges' | 'disrupted'>('all')
  const [search, setSearch] = useState('')
  const [localClosedCorridors, setLocalClosedCorridors] = useState<string[]>([])
  const [localFloodedCorridors, setLocalFloodedCorridors] = useState<string[]>([])

  // Staged controls for explicit "Run Simulation" workflow (initialized strictly from authority's place!)
  const [selRoadId, setSelRoadId] = useState(authorityRoads[0]?.id ?? '')
  const [selShelterId, setSelShelterId] = useState(authorityShelters[0]?.id ?? '')
  const [selShelterCap, setSelShelterCap] = useState<number>(
    authorityShelters[0]?.capacity ?? 1000,
  )
  const [selVillageId, setSelVillageId] = useState(authorityVillages[0]?.id ?? '')

  const effectiveRoadId = authorityRoads.some((r) => r.id === selRoadId)
    ? selRoadId
    : (authorityRoads[0]?.id ?? '')
  const effectiveShelterId = authorityShelters.some((s) => s.id === selShelterId)
    ? selShelterId
    : (authorityShelters[0]?.id ?? '')
  const effectiveVillageId = authorityVillages.some((v) => v.id === selVillageId)
    ? selVillageId
    : (authorityVillages[0]?.id ?? '')
  const [stagedClosedRoads, setStagedClosedRoads] = useState<string[]>(closedRoadIds)
  const [stagedUnavailable, setStagedUnavailable] = useState<string[]>(unavailableShelterIds)
  const [stagedCaps, setStagedCaps] = useState<Record<string, number>>(capacityOverrides)
  const [stagedDemand, setStagedDemand] = useState<number>(demandMultiplier)
  const [stagedRiskBumps, setStagedRiskBumps] = useState<
    Record<string, { vulnerability: Vulnerability; evac_target: number }>
  >({})

  // Keep staged road closures & demand aligned when changed directly on the map or externally
  const [prevClosedRoadIds, setPrevClosedRoadIds] = useState(closedRoadIds)
  if (prevClosedRoadIds !== closedRoadIds) {
    setPrevClosedRoadIds(closedRoadIds)
    setStagedClosedRoads(closedRoadIds)
  }

  const [prevDemandMultiplier, setPrevDemandMultiplier] = useState(demandMultiplier)
  if (prevDemandMultiplier !== demandMultiplier) {
    setPrevDemandMultiplier(demandMultiplier)
    setStagedDemand(demandMultiplier)
  }

  // Sync shelter capacity input when user changes dropdown selection
  const handleSelectShelter = (sid: string) => {
    setSelShelterId(sid)
    const s = authorityShelters.find((item) => item.id === sid)
    setSelShelterCap(stagedCaps[sid] ?? capacityOverrides[sid] ?? s?.capacity ?? 1000)
  }

  const stageCloseRoad = () => {
    if (!effectiveRoadId) return
    if (isNonKarnatakaAuthority) {
      setLocalClosedCorridors((prev) =>
        prev.includes(effectiveRoadId) ? prev.filter((id) => id !== effectiveRoadId) : [...prev, effectiveRoadId],
      )
    }
    setStagedClosedRoads((prev) =>
      prev.includes(effectiveRoadId) ? prev.filter((id) => id !== effectiveRoadId) : [...prev, effectiveRoadId],
    )
  }

  const stageToggleShelterUnavailable = () => {
    if (!effectiveShelterId) return
    setStagedUnavailable((prev) =>
      prev.includes(effectiveShelterId)
        ? prev.filter((id) => id !== effectiveShelterId)
        : [...prev, effectiveShelterId],
    )
  }

  const stageShelterCapacity = () => {
    if (!effectiveShelterId) return
    setStagedCaps((prev) => ({ ...prev, [effectiveShelterId]: Math.max(0, Number(selShelterCap) || 0) }))
  }

  const stageEscalateVillage = () => {
    const v = authorityVillages.find((item) => item.id === effectiveVillageId)
    if (!v) return
    const cur = stagedRiskBumps[effectiveVillageId] ?? {
      vulnerability: v.vulnerability,
      evac_target: v.evac_target,
    }
    const nextVuln = NEXT_RISK[cur.vulnerability] ?? 'critical'
    const bumpedTarget = Math.min(v.population, Math.round(cur.evac_target * 1.2))
    setStagedRiskBumps((prev) => ({
      ...prev,
      [effectiveVillageId]: { vulnerability: nextVuln, evac_target: bumpedTarget },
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
    setLocalClosedCorridors([])
    setLocalFloodedCorridors([])
    setStagedUnavailable([])
    setStagedCaps({})
    setStagedRiskBumps({})
    setStagedDemand(1.0)
    onResetAll()
  }

  const closedSet = new Set(useLocalStreetModel ? closedRoadIds : localClosedCorridors)
  const floodedSet = new Set(useLocalStreetModel ? floodedRoadIds : localFloodedCorridors)

  const cycleAuthorityRoad = (roadId: string) => {
    if (useLocalStreetModel) {
      onCycleRoadStatus(roadId)
      return
    }
    if (localClosedCorridors.includes(roadId)) {
      setLocalClosedCorridors((p) => p.filter((id) => id !== roadId))
    } else if (localFloodedCorridors.includes(roadId)) {
      setLocalFloodedCorridors((p) => p.filter((id) => id !== roadId))
      setLocalClosedCorridors((p) => [...p, roadId])
    } else {
      setLocalFloodedCorridors((p) => [...p, roadId])
    }
  }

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

  const filteredRoads = authorityRoads.filter((r) => {
    if (!isSuperAdmin && !scopedDistrict && matrixDistrictFilter !== 'ALL' && (r.district ?? '') !== matrixDistrictFilter) {
      return false
    }
    if (roadFilter === 'bridges' && !r.is_bridge) return false
    if (roadFilter === 'disrupted' && !closedSet.has(r.id) && !floodedSet.has(r.id)) return false
    const q = search.trim().toLowerCase()
    if (q) {
      const hay = `${r.name} ${r.district ?? ''} ${r.state ?? ''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Disaster Simulation — ${placeSimLabel}`}
        description={`Stage road closures, shelter outages, demand surges & capacity changes strictly for ${placeSimLabel}.`}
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
            <div className="flex flex-wrap items-center gap-2">
              {isSuperAdmin && (
                <select
                  value={matrixStateFilter}
                  onChange={(e) => setMatrixStateFilter(e.target.value)}
                  className="h-8 rounded-md border border-sky-500/40 bg-slate-900 px-2.5 text-xs text-sky-100"
                  aria-label="Disruption Controls State or UT Scope"
                >
                  <option value="ALL">All 36 States &amp; UTs (National)</option>
                  {ALL_CORRIDOR_STATES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                  <option value="LOCAL_MANGALURU">Local Street Detail (OR-Tools)</option>
                </select>
              )}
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
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {/* 1. Close a selected road */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
            <label className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
              <Ban className="h-3.5 w-3.5 text-red-400" /> 1. Close / Reopen Road ({placeSimLabel})
            </label>
            <select
              value={effectiveRoadId}
              onChange={(e) => setSelRoadId(e.target.value)}
              className="w-full h-8 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-100"
            >
              {authorityRoads.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} {stagedClosedRoads.includes(r.id) || localClosedCorridors.includes(r.id) ? '(Closed)' : ''}
                </option>
              ))}
            </select>
            <Button
              variant={stagedClosedRoads.includes(effectiveRoadId) ? 'outline' : 'destructive'}
              size="sm"
              className="w-full"
              onClick={stageCloseRoad}
            >
              {stagedClosedRoads.includes(effectiveRoadId) ? 'Stage Reopen Road' : 'Stage Close Road'}
            </Button>
          </div>

          {/* 2. Mark a shelter unavailable */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
            <label className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
              <ShieldOff className="h-3.5 w-3.5 text-amber-400" /> 2. Mark Shelter Unavailable
            </label>
            <select
              value={effectiveShelterId}
              onChange={(e) => handleSelectShelter(e.target.value)}
              className="w-full h-8 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-100"
            >
              {authorityShelters.length === 0 ? (
                <option value="">No shelters in active scenario</option>
              ) : (
                authorityShelters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {stagedUnavailable.includes(s.id) ? '(Unavailable)' : ''}
                  </option>
                ))
              )}
            </select>
            <Button
              variant={stagedUnavailable.includes(effectiveShelterId) ? 'outline' : 'secondary'}
              size="sm"
              className="w-full"
              disabled={!effectiveShelterId}
              onClick={stageToggleShelterUnavailable}
            >
              {stagedUnavailable.includes(effectiveShelterId) ? 'Restore Shelter' : 'Mark Unavailable'}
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
              <Button variant="outline" size="sm" disabled={!effectiveShelterId} onClick={stageShelterCapacity}>
                Apply
              </Button>
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              Target: {authorityShelters.find((s) => s.id === effectiveShelterId)?.name ?? 'None'}
            </div>
          </div>

          {/* 4. Increase settlement demand */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-2">
            <label className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-orange-400" /> 4. Stress-Test Settlement Surge
            </label>
            <select
              value={effectiveVillageId}
              onChange={(e) => setSelVillageId(e.target.value)}
              className="w-full h-8 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-100"
            >
              {authorityVillages.length === 0 ? (
                <option value="">No exposed settlements</option>
              ) : (
                authorityVillages.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({(stagedRiskBumps[v.id]?.vulnerability ?? v.vulnerability).toUpperCase()})
                  </option>
                ))
              )}
            </select>
            <Button variant="outline" size="sm" className="w-full" disabled={!effectiveVillageId} onClick={stageEscalateVillage}>
              Stage +20% Evac Surge
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Quick Preset Scenarios (hidden for non-Karnataka authorities so Mangaluru presets never leak) */}
      {!isNonKarnatakaAuthority && (
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
        {region.scenarios.map((sc) => {
          const active = sc.id === activeScenarioId
          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => {
                setStagedClosedRoads(sc.closed_road_ids)
                setStagedUnavailable([])
                setStagedCaps({})
                setStagedRiskBumps({})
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
      )}

      {/* Before-and-After Delta KPIs (Headline = signed delta vs baseline; Subtext = baseline/current) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Avg ETA Delta"
          value={etaDelta === 0 ? '0 min' : `${etaDelta > 0 ? '+' : ''}${etaDelta} min`}
          sub={
            etaDelta === 0
              ? `Baseline: ${plan.avg_travel_min} min`
              : `Current: ${plan.avg_travel_min} min · Baseline: ${beforeRef.avg_travel_min} min`
          }
          icon={<TrendingUp className="h-4 w-4" />}
          accent={etaDelta > 1 ? 'red' : etaDelta > 0 ? 'amber' : 'emerald'}
        />
        <StatCard
          label="Unserved Change"
          value={unservedDelta === 0 ? '0' : `${unservedDelta > 0 ? '+' : ''}${formatNumber(unservedDelta)}`}
          sub={
            unservedDelta === 0
              ? `Baseline: ${formatNumber(plan.total_unassigned)}`
              : `Current: ${formatNumber(plan.total_unassigned)} · Baseline: ${formatNumber(beforeRef.total_unassigned)}`
          }
          icon={<AlertTriangle className="h-4 w-4" />}
          accent={unservedDelta > 0 || plan.total_unassigned > 0 ? 'red' : 'emerald'}
        />
        <StatCard
          label="Travel Cost Delta"
          value={costDelta === 0 ? '0' : `${costDelta > 0 ? '+' : ''}${formatNumber(costDelta)}`}
          sub={
            costDelta === 0
              ? `Baseline: ${formatNumber(plan.total_travel_cost ?? 0)}`
              : `Current: ${formatNumber(plan.total_travel_cost ?? 0)} · Baseline: ${formatNumber(beforeRef.total_travel_cost ?? 0)}`
          }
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
      {changeExplanation && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 px-4 py-2.5 text-xs text-amber-200">
          <strong>Automatic Replanning Summary:</strong> {changeExplanation.summary}
          {changeExplanation.offline_shelters.length > 0 && (
            <span className="ml-2 text-amber-300">Offline shelters: {changeExplanation.offline_shelters.join(', ')}.</span>
          )}
        </div>
      )}

      {recommendations.length > 0 && (
        <RecommendationsPanel recommendations={recommendations} compact />
      )}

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
                  <XAxis dataKey="metric" tick={{ fill: '#f1f5f9', fontSize: 11 }} axisLine={{ stroke: '#334155' }} tickLine={false} />
                  <YAxis tick={{ fill: '#f1f5f9', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f8fafc' }}
                    labelStyle={{ color: '#f8fafc', fontWeight: 700 }}
                    itemStyle={{ color: '#f1f5f9' }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: '#f1f5f9' }} />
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
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-stretch">
        <div className="xl:col-span-7 flex flex-col min-h-[505px]">
          {!(
            useLocalStreetModel ||
            (authUser?.role === 'DISTRICT_AUTHORITY' &&
              ['dakshina kannada', 'mangaluru'].includes((authUser.district ?? '').toLowerCase()))
          ) ? (
            cycloneStatus ? (
              <IndiaCycloneMap
                status={cycloneStatus}
                syncPlan={syncPlan}
                stateBoundaries={stateBoundaries}
                districtBoundaries={districtBoundaries}
                minHeight="100%"
                evacuationMode
                focusState={
                  isSuperAdmin
                    ? (matrixStateFilter === 'LOCAL_MANGALURU' ? 'Karnataka' : matrixStateFilter)
                    : (authUser?.state ?? 'ALL')
                }
                roadRoutesMap={roadRoutesMap}
                selectedRouteKey={selectedIndiaRouteKey}
                onSelectRouteKey={onSelectIndiaRouteKey}
                nationalMapData={isSuperAdmin ? nationalMapData : null}
              />
            ) : (
              <div className="flex-1 min-h-[505px] flex items-center justify-center rounded-xl border border-slate-800 bg-slate-950 text-xs text-slate-400">
                Loading {placeSimLabel} simulation map...
              </div>
            )
          ) : (
            <EvacuationMap
              region={region}
              plan={plan}
              closedRoadIds={closedRoadIds}
              floodedRoadIds={floodedRoadIds}
              selectedRouteId={selectedRouteId}
              onCycleRoadStatus={onCycleRoadStatus}
              onSelectRoute={onSelectRoute}
              minHeight={505}
            />
          )}
        </div>

        <Card className="xl:col-span-5 flex flex-col max-h-[505px]">
          <CardHeader className="pb-2">
            <CardTitle>
              Road &amp; Bridge Control Matrix —{' '}
              {isSuperAdmin
                ? matrixStateFilter === 'ALL'
                  ? 'All 28 States & 8 UTs'
                  : matrixStateFilter === 'LOCAL_MANGALURU'
                    ? 'Mangaluru Street Model'
                    : matrixStateFilter
                : placeSimLabel}{' '}
              <span className="text-xs font-mono font-normal text-sky-300">({filteredRoads.length})</span>
            </CardTitle>
            <CardDescription>
              {isSuperAdmin
                ? 'Major highways, coastal corridors, passes & bridges across all 36 States & UTs (demo). Click any segment to toggle Open → Flooded → Closed.'
                : `Demo highway & bridge corridors strictly for ${placeSimLabel}. Click any segment to toggle Open → Flooded → Closed.`}
            </CardDescription>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {isSuperAdmin && (
                <select
                  value={matrixStateFilter}
                  onChange={(e) => setMatrixStateFilter(e.target.value)}
                  className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100 max-w-[190px]"
                  aria-label="Filter Road & Bridge Matrix by State or UT"
                >
                  <option value="ALL">All 36 States &amp; UTs</option>
                  {ALL_CORRIDOR_STATES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                  <option value="LOCAL_MANGALURU">Local Street Detail (OR-Tools)</option>
                </select>
              )}
              {!isSuperAdmin && !scopedDistrict && matrixAvailableDistricts.length > 1 && (
                <select
                  value={matrixDistrictFilter}
                  onChange={(e) => setMatrixDistrictFilter(e.target.value)}
                  className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100 max-w-[180px]"
                  aria-label={`Filter corridors by district in ${scopedState}`}
                >
                  <option value="ALL">All Districts ({matrixAvailableDistricts.length})</option>
                  {matrixAvailableDistricts.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              )}
              <div className="relative flex-1 min-w-[130px]">
                <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter road, district, state..." className="pl-8" />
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
                  onClick={() => cycleAuthorityRoad(road.id)}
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
                    <div className="text-[10px] text-slate-400 truncate">
                      {road.district ? `${road.district}` : ''}
                      {isSuperAdmin && matrixStateFilter === 'ALL' && road.state ? `, ${road.state}` : ''}
                      {road.district || (isSuperAdmin && matrixStateFilter === 'ALL') ? ' · ' : ''}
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
