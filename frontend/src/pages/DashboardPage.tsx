import { useMemo, useState } from 'react'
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
import { IndiaCycloneMap } from '@/components/IndiaCycloneMap'
import { RecommendationsPanel } from '@/components/RecommendationsPanel'
import type { AuthUser, NationalMapOverviewPayload, NationalSummaryPayload } from '@/lib/auth'
import { getBedStatus } from '@/lib/shelterStatus'
import type { RoadRouteOption } from '@/lib/routing'
import type {
  ActivityEvent,
  CompletionTimeMetrics,
  CycloneStatusPayload,
  OptimizationPlan,
  OptimizationRecommendation,
  RegionPayload,
  SynchronizedPlanPayload,
} from '@/lib/types'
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
  cycloneStatus: CycloneStatusPayload | null
  syncPlan: SynchronizedPlanPayload | null
  stateBoundaries: GeoJSON.FeatureCollection | null
  districtBoundaries: GeoJSON.FeatureCollection | null
  authUser: AuthUser | null
  nationalSummary?: NationalSummaryPayload | null
  nationalMapData?: NationalMapOverviewPayload | null
  roadRoutesMap?: Record<string, RoadRouteOption[]>
  selectedIndiaRouteKey?: string | null
  onSelectIndiaRouteKey?: (key: string | null) => void
  recommendations: OptimizationRecommendation[]
  completionMetrics: CompletionTimeMetrics | null
  optimizing: boolean
  onGeneratePlan: () => void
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

function normalizeRisk(raw?: string): 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' {
  const up = (raw ?? 'LOW').toUpperCase()
  if (up === 'VERY HIGH' || up === 'CRITICAL') return 'CRITICAL'
  if (up === 'HIGH') return 'HIGH'
  if (up === 'MODERATE') return 'MODERATE'
  return 'LOW'
}

export function DashboardPage({
  activityLog,
  cycloneStatus,
  syncPlan,
  stateBoundaries,
  districtBoundaries,
  authUser,
  nationalSummary = null,
  nationalMapData = null,
  roadRoutesMap = {},
  selectedIndiaRouteKey = null,
  onSelectIndiaRouteKey,
  completionMetrics,
  optimizing,
  onGeneratePlan,
  onNavigate,
}: DashboardPageProps) {
  // === Authority Jurisdiction Scoping + CEO National / State / District Switcher ===
  const isSuperAdmin = !authUser || authUser.role === 'SUPER_ADMIN'
  const [ceoStatePick, setCeoStatePick] = useState<string>('ALL')
  const [ceoDistrictPick, setCeoDistrictPick] = useState<string>('ALL')

  const scopedState = isSuperAdmin
    ? (ceoStatePick === 'ALL' ? null : ceoStatePick)
    : (authUser?.state ?? null)
  const scopedDistrict = isSuperAdmin
    ? (ceoDistrictPick === 'ALL' ? null : ceoDistrictPick)
    : (authUser?.district ?? null)

  const ceoAvailableStates = useMemo(() => {
    if (isSuperAdmin && nationalSummary?.by_state?.length) {
      return nationalSummary.by_state.map((s) => s.state).sort()
    }
    return Array.from(new Set((syncPlan?.villages ?? []).map((v) => v.state))).sort()
  }, [isSuperAdmin, nationalSummary, syncPlan?.villages])
  const ceoAvailableDistricts = useMemo(
    () =>
      Array.from(
        new Set(
          (syncPlan?.villages ?? [])
            .filter((v) => !scopedState || v.state === scopedState)
            .map((v) => v.district),
        ),
      ).sort(),
    [syncPlan?.villages, scopedState],
  )

  const placeLabel = scopedDistrict
    ? `${scopedDistrict}, ${scopedState}`
    : scopedState
      ? scopedState
      : 'India (28 States & 8 UTs)'

  const matchesScope = (st?: string | null, dist?: string | null): boolean => {
    if (scopedState && (st ?? '').toLowerCase() !== scopedState.toLowerCase()) return false
    if (scopedDistrict && (dist ?? '').toLowerCase() !== scopedDistrict.toLowerCase()) return false
    return true
  }

  // Strictly scoped villages, shelters, allocations & relief rows for this authority's place
  const scopedVillages = useMemo(
    () => (syncPlan?.villages ?? []).filter((v) => matchesScope(v.state, v.district)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syncPlan?.villages, isSuperAdmin, scopedState, scopedDistrict],
  )
  const scopedShelters = useMemo(
    () => (syncPlan?.shelters ?? []).filter((s) => matchesScope(s.state, s.district)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syncPlan?.shelters, isSuperAdmin, scopedState, scopedDistrict],
  )
  const scopedAllocations = useMemo(
    () => (syncPlan?.allocations ?? []).filter((a) => matchesScope(a.state, a.district)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syncPlan?.allocations, isSuperAdmin, scopedState, scopedDistrict],
  )
  const scopedReliefRows = useMemo(
    () => (syncPlan?.relief.per_shelter ?? []).filter((r) => matchesScope(r.state, r.district)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [syncPlan?.relief.per_shelter, isSuperAdmin, scopedState, scopedDistrict],
  )

  // === Live computed KPIs: ALL-INDIA summed totals for ADMIN (36 States & UTs / 752 Districts); strictly scoped otherwise ===
  const natStateRow = useMemo(() => {
    if (!isSuperAdmin || !nationalSummary || ceoDistrictPick !== 'ALL' || ceoStatePick === 'ALL') return null
    return nationalSummary.by_state.find((s) => s.state === ceoStatePick) ?? null
  }, [isSuperAdmin, nationalSummary, ceoStatePick, ceoDistrictPick])

  const useNationalTotals = Boolean(isSuperAdmin && nationalSummary && ceoDistrictPick === 'ALL' && (ceoStatePick === 'ALL' || natStateRow))

  const scenPopAtRisk = scopedVillages.reduce((acc, v) => acc + v.estimated_population, 0)
  const scenEvacTarget = scopedVillages.reduce((acc, v) => acc + v.estimated_evac_requirement, 0)
  const scenEvacuated = scopedAllocations.reduce((acc, a) => acc + a.assigned_evacuees, 0)
  const scenUnassigned = Math.max(0, scenEvacTarget - scenEvacuated)
  const scenCoveragePct = scenEvacTarget > 0 ? Math.min(100, Number(((scenEvacuated / scenEvacTarget) * 100).toFixed(1))) : 100

  const totalPopulationAtRisk = useNationalTotals
    ? (natStateRow ? natStateRow.estimated_population : nationalSummary!.totals.estimated_population)
    : scenPopAtRisk
  const totalEvacTarget = useNationalTotals
    ? (natStateRow ? natStateRow.evacuation_demand : nationalSummary!.totals.evacuation_demand)
    : scenEvacTarget
  const totalEvacuated = useNationalTotals
    ? (natStateRow ? natStateRow.occupied_beds : nationalSummary!.totals.occupied_beds)
    : scenEvacuated
  const totalUnassigned = useNationalTotals
    ? Math.max(0, totalEvacTarget - totalEvacuated)
    : scenUnassigned
  const coveragePct = useNationalTotals
    ? scenCoveragePct
    : totalEvacTarget > 0 ? Math.min(100, Number(((totalEvacuated / totalEvacTarget) * 100).toFixed(1))) : 100
  const displaySettlementCount = useNationalTotals
    ? (natStateRow ? natStateRow.settlement_count : nationalSummary!.settlements_count)
    : scopedVillages.length
  const displayShelterCount = useNationalTotals
    ? (natStateRow ? natStateRow.shelter_count : nationalSummary!.shelters_count)
    : scopedShelters.length
  const displayDistrictCount = useNationalTotals
    ? (natStateRow ? natStateRow.district_count : nationalSummary!.verified_boundary_districts)
    : new Set(scopedVillages.map((v) => v.district)).size
  const displayRouteCount = useNationalTotals
    ? (natStateRow ? natStateRow.road_count : nationalSummary!.roads_count)
    : scopedAllocations.length

  const criticalVillages = scopedVillages.filter(
    (v) => normalizeRisk(v.risk_category ?? v.cyclone_exposure_level) === 'CRITICAL',
  ).length
  const highVillages = scopedVillages.filter(
    (v) => normalizeRisk(v.risk_category ?? v.cyclone_exposure_level) === 'HIGH',
  ).length

  const shelterMetrics = useMemo(() => {
    let totalCap = 0
    let totalOcc = 0
    let totalAvail = 0
    let availHubs = 0
    let fullHubs = 0
    let closedHubs = 0
    let clearAssigned = 0
    let constrainedAssigned = 0

    for (const sh of scopedShelters) {
      const bed = getBedStatus({
        totalBeds: sh.total_beds ?? sh.capacity,
        occupiedBeds: sh.occupied_beds ?? sh.assigned_occupancy,
        operationalStatus: sh.operational_status,
      })
      totalCap += bed.totalBeds
      totalOcc += bed.occupiedBeds
      totalAvail += bed.availableBeds
      if (bed.availableBeds > 0 && bed.status !== 'UNAVAILABLE') availHubs += 1
      if (bed.status === 'FULL') fullHubs += 1
      if (bed.status === 'UNAVAILABLE') closedHubs += 1
      if (bed.status === 'AVAILABLE') clearAssigned += bed.occupiedBeds
      else constrainedAssigned += bed.occupiedBeds
    }
    const displayCap = useNationalTotals
      ? (natStateRow ? natStateRow.total_shelter_capacity : nationalSummary!.totals.total_shelter_capacity)
      : totalCap
    const displayOcc = useNationalTotals
      ? (natStateRow ? natStateRow.occupied_beds : nationalSummary!.totals.occupied_beds)
      : totalOcc
    const displayAvail = useNationalTotals
      ? (natStateRow ? natStateRow.available_beds : nationalSummary!.totals.available_beds)
      : totalAvail

    return {
      totalCap: displayCap,
      totalOcc: displayOcc,
      totalAvail: displayAvail,
      availHubs,
      fullHubs,
      closedHubs,
      clearAssigned,
      constrainedAssigned,
    }
  }, [scopedShelters, useNationalTotals, natStateRow, nationalSummary])

  const occupancyPct =
    shelterMetrics.totalCap > 0
      ? Number(((shelterMetrics.totalOcc / shelterMetrics.totalCap) * 100).toFixed(1))
      : 0

  // === Scoped Recent Emergency Alerts (matching authority's place ONLY) ===
  const emergencyAlerts = useMemo(() => {
    const out: {
      id: string
      severity: 'critical' | 'warning' | 'info'
      title: string
      detail: string
      source: string
    }[] = []

    const placeLower = placeLabel.toLowerCase()
    const rawAlerts = syncPlan?.alerts ?? []
    for (let i = 0; i < rawAlerts.length; i++) {
      const a = rawAlerts[i]
      const loc = (a.location ?? '').toLowerCase()
      const matchesPlace =
        isSuperAdmin ||
        !loc ||
        loc.includes('all') ||
        (scopedState ? loc.includes(scopedState.toLowerCase()) : false) ||
        (scopedDistrict ? loc.includes(scopedDistrict.toLowerCase()) : false) ||
        loc.includes(placeLower)
      if (!matchesPlace) continue
      const sev: 'critical' | 'warning' | 'info' =
        a.severity === 'critical' ? 'critical' : a.severity === 'warning' ? 'warning' : 'info'
      out.push({
        id: a.id ?? `al-sync-${i}`,
        severity: sev,
        title: a.title ?? `${a.category ?? 'ALERT'} — ${a.location ?? placeLabel}`,
        detail: a.reason ?? a.detail ?? a.recommended_action ?? '',
        source: a.origin === 'official_imd' ? 'Official IMD' : 'System Auto',
      })
    }

    // Add live shelter full / closed alerts strictly inside this authority's jurisdiction
    for (const sh of scopedShelters) {
      const bed = getBedStatus({
        totalBeds: sh.total_beds ?? sh.capacity,
        occupiedBeds: sh.occupied_beds ?? sh.assigned_occupancy,
        operationalStatus: sh.operational_status,
      })
      if (bed.status === 'FULL') {
        out.push({
          id: `al-full-${sh.id}`,
          severity: 'critical',
          title: `Shelter FULL: ${sh.name}`,
          detail: `${formatNumber(bed.occupiedBeds)} / ${formatNumber(bed.totalBeds)} beds occupied (0 available) in ${sh.district}, ${sh.state}.`,
          source: 'Bed Status Engine',
        })
      } else if (bed.status === 'UNAVAILABLE') {
        out.push({
          id: `al-off-${sh.id}`,
          severity: 'warning',
          title: `Shelter Closed/Unverified: ${sh.name}`,
          detail: `Offline for intake in ${sh.district}, ${sh.state}. Evacuees routed to alternate shelters.`,
          source: 'Bed Status Engine',
        })
      }
    }

    if (out.length === 0) {
      out.push({
        id: 'al-calm',
        severity: 'info',
        title: `No critical alerts for ${placeLabel}`,
        detail: `${scopedVillages.length} monitored settlements and ${scopedShelters.length} shelters under current scenario.`,
        source: 'Operations',
      })
    }
    return out.slice(0, 10)
  }, [syncPlan?.alerts, scopedShelters, scopedVillages.length, isSuperAdmin, scopedState, scopedDistrict, placeLabel])

  const activeAlertCount = emergencyAlerts.filter((a) => a.severity !== 'info').length

  // === Scoped AI / Optimization Recommendations (computed dynamically from THIS place's data) ===
  const scopedRecommendations = useMemo<OptimizationRecommendation[]>(() => {
    const recs: OptimizationRecommendation[] = []
    // 1. Prioritize closest CRITICAL settlement
    const critList = scopedVillages
      .filter((v) => normalizeRisk(v.risk_category ?? v.cyclone_exposure_level) === 'CRITICAL')
      .sort((a, b) => a.distance_to_track_km - b.distance_to_track_km)
    if (critList.length > 0) {
      const top = critList[0]
      recs.push({
        id: `rec-prio-${top.id}`,
        category: 'priority',
        severity: 'critical',
        title: `Prioritize ${top.name} (${top.district})`,
        detail: `CRITICAL automatic risk · ${top.distance_to_track_km} km from cyclone track · est. ${formatNumber(top.estimated_evac_requirement)} evacuees.`,
        action_label: 'Priority 1',
      })
    }

    // 2. Capacity shortages per shelter/district
    for (const sh of scopedShelters.filter((s) => s.capacity_shortage > 0).slice(0, 2)) {
      recs.push({
        id: `rec-cap-${sh.id}`,
        category: 'capacity',
        severity: 'critical',
        title: `Add +${formatNumber(sh.capacity_shortage)} beds in ${sh.district}`,
        detail: `${sh.name} reached capacity (${formatNumber(sh.assigned_occupancy)} / ${formatNumber(sh.capacity)}). Open standby shelters in ${sh.state}.`,
        action_label: 'Capacity Shortage',
      })
    }

    // 3. Relief shortfalls inside this jurisdiction
    const topFoodShort = [...scopedReliefRows].sort((a, b) => b.food_shortage - a.food_shortage)[0]
    if (topFoodShort && topFoodShort.food_shortage > 0) {
      recs.push({
        id: `rec-food-${topFoodShort.shelter_id}`,
        category: 'relief',
        severity: 'warning',
        title: `Dispatch +${formatNumber(topFoodShort.food_shortage)} meals to ${topFoodShort.district}`,
        detail: `${topFoodShort.shelter_name} projected food shortfall over 3-day plan.`,
        action_label: 'Food Dispatch',
      })
    }
    const topWaterShort = [...scopedReliefRows].sort((a, b) => b.water_shortage - a.water_shortage)[0]
    if (topWaterShort && topWaterShort.water_shortage > 0) {
      recs.push({
        id: `rec-water-${topWaterShort.shelter_id}`,
        category: 'relief',
        severity: 'warning',
        title: `Dispatch +${formatNumber(topWaterShort.water_shortage)} L water to ${topWaterShort.district}`,
        detail: `${topWaterShort.shelter_name} projected drinking water shortfall (3 L/person/day).`,
        action_label: 'Water Tanker',
      })
    }

    // 4. Full / closed shelters notice
    const fullSh = scopedShelters.find(
      (s) => getBedStatus({ totalBeds: s.total_beds ?? s.capacity, occupiedBeds: s.occupied_beds ?? s.assigned_occupancy, operationalStatus: s.operational_status }).status === 'FULL',
    )
    if (fullSh) {
      recs.push({
        id: `rec-full-${fullSh.id}`,
        category: 'shelter',
        severity: 'warning',
        title: `Stop intake at ${fullSh.name}`,
        detail: `RED status (0 beds available). Route incoming evacuees to nearby operational shelters in ${fullSh.district}.`,
        action_label: 'Shelter Full',
      })
    }

    if (recs.length === 0) {
      recs.push({
        id: 'rec-nom',
        category: 'nominal',
        severity: 'info',
        title: `All monitored resources nominal for ${placeLabel}`,
        detail: scopedVillages.length === 0
          ? 'No active cyclone exposure in this jurisdiction under the selected scenario.'
          : `${formatNumber(totalEvacuated)} evacuees assigned within operational shelter capacities.`,
        action_label: 'Nominal',
      })
    }
    return recs
  }, [scopedVillages, scopedShelters, scopedReliefRows, totalEvacuated, placeLabel])

  // === Chart 1: Population Distribution (All 36 States & UTs summed for ADMIN; scoped settlements otherwise) ===
  const populationChartData =
    useNationalTotals && !natStateRow && nationalSummary?.by_state?.length
      ? [...nationalSummary.by_state]
          .sort((a, b) => b.estimated_population - a.estimated_population)
          .slice(0, 18)
          .map((st) => {
            const gapRatio = st.evacuation_demand > 0 ? Math.max(0, st.evacuation_demand - st.occupied_beds) / st.evacuation_demand : 0
            const rCat: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' =
              gapRatio >= 0.45 ? 'CRITICAL' : gapRatio >= 0.3 ? 'HIGH' : gapRatio >= 0.15 ? 'MODERATE' : 'LOW'
            const riskColor =
              rCat === 'CRITICAL' ? '#ef4444' : rCat === 'HIGH' ? '#f97316' : rCat === 'MODERATE' ? '#eab308' : '#10b981'
            return {
              name: `${st.state} (${st.district_count})`,
              fullName: `${st.state} — ${st.district_count} verified districts (${st.settlement_count} settlements)`,
              district: `${st.district_count} districts`,
              state: st.state,
              riskLevel: rCat,
              riskColor,
              population: st.estimated_population,
              evacTarget: st.evacuation_demand,
              districtCensus2011: null,
              censusYear: 2011,
              formula: 'Sum of all settlements inside state/UT',
              populationSource: 'All-India 752-district demo dataset',
            }
          })
      : scopedVillages.slice(0, 14).map((v) => {
          const rCat = normalizeRisk(v.risk_category ?? v.cyclone_exposure_level)
          const riskColor =
            rCat === 'CRITICAL'
              ? '#ef4444'
              : rCat === 'HIGH'
                ? '#f97316'
                : rCat === 'MODERATE'
                  ? '#eab308'
                  : '#10b981'
          return {
            name: `${v.name} — ${v.district}`,
            fullName: `${v.name} (${v.district}, ${v.state})`,
            district: v.district,
            state: v.state,
            riskLevel: rCat,
            riskColor,
            population: v.estimated_population,
            evacTarget: v.estimated_evac_requirement,
            districtCensus2011: v.district_census_2011_pop ?? null,
            censusYear: v.census_year ?? 2011,
            formula: v.evacuation_formula ?? '',
            populationSource: v.population_source ?? 'Planning estimate',
          }
        })

  // === Chart 2: Shelter Occupancy (All-India state sums for ADMIN; scoped shelters otherwise) ===
  const shelterChartData =
    useNationalTotals && !natStateRow && nationalSummary?.by_state?.length
      ? [...nationalSummary.by_state]
          .sort((a, b) => b.total_shelter_capacity - a.total_shelter_capacity)
          .slice(0, 14)
          .map((st) => ({
            name: st.state,
            fullName: `${st.state} — ${st.shelter_count} shelters across ${st.district_count} districts`,
            occupied: st.occupied_beds,
            available: st.available_beds,
            statusLabel: st.available_beds > 0 ? 'Beds Open' : 'Full',
          }))
      : scopedShelters.slice(0, 12).map((s) => {
          const bed = getBedStatus({
            totalBeds: s.total_beds ?? s.capacity,
            occupiedBeds: s.occupied_beds ?? s.assigned_occupancy,
            operationalStatus: s.operational_status,
          })
          return {
            name: s.name.replace(' Cyclone Relief Center (Demo)', '').replace(' High-Ground Relief Hub (Demo)', ''),
            fullName: `${s.name} (${s.district}, ${s.state})`,
            occupied: bed.occupiedBeds,
            available: bed.availableBeds,
            statusLabel: bed.label,
          }
        })

  // === Chart 3: Evacuation Status Breakdown (strictly scoped) ===
  const statusChartData = [
    { name: 'Assigned (Open Hub)', value: shelterMetrics.clearAssigned, color: '#10b981' },
    { name: 'Assigned (Full/Near-Cap)', value: shelterMetrics.constrainedAssigned, color: '#f59e0b' },
    { name: 'Unallocated / Shortage', value: totalUnassigned, color: '#ef4444' },
  ].filter((item) => item.value > 0)

  // === State-Wise National Sum Breakdown (All 36 States & UTs for ADMIN) ===
  const statePerfData = useMemo(() => {
    if (!isSuperAdmin || ceoStatePick !== 'ALL') return []
    if (nationalSummary?.by_state?.length) {
      return [...nationalSummary.by_state]
        .sort((a, b) => b.estimated_population - a.estimated_population)
        .map((st) => ({
          name: st.state,
          fullName: `${st.state} (${st.district_count} dist. · Pop ${formatNumber(st.estimated_population)})`,
          assigned: st.occupied_beds,
          unassigned: Math.max(0, st.evacuation_demand - st.occupied_beds),
        }))
    }
    const bySt = new Map<string, { assigned: number; demand: number }>()
    for (const v of syncPlan?.villages ?? []) {
      const cur = bySt.get(v.state) ?? { assigned: 0, demand: 0 }
      cur.demand += v.estimated_evac_requirement
      bySt.set(v.state, cur)
    }
    for (const a of syncPlan?.allocations ?? []) {
      const cur = bySt.get(a.state) ?? { assigned: 0, demand: 0 }
      cur.assigned += a.assigned_evacuees
      bySt.set(a.state, cur)
    }
    return [...bySt.entries()].map(([state, d]) => ({
      name: state,
      fullName: state,
      assigned: d.assigned,
      unassigned: Math.max(0, d.demand - d.assigned),
    }))
  }, [isSuperAdmin, ceoStatePick, nationalSummary, syncPlan?.villages, syncPlan?.allocations])

  const scopedFoodReq = scopedReliefRows.reduce((s, r) => s + r.food_required, 0)
  const scopedWaterReq = scopedReliefRows.reduce((s, r) => s + r.water_required, 0)

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Command Dashboard — ${placeLabel}`}
        description={`Live automatic cyclone exposure, evacuation posture, shelter availability & relief balance for ${placeLabel}.`}
        badge={
          <Badge variant={syncPlan?.is_demo_mode ? 'warning' : 'success'}>
            {syncPlan?.is_demo_mode ? 'DEMO MODE' : 'LIVE IMD'} · {authUser?.role === 'SUPER_ADMIN' ? 'ADMIN' : authUser?.role.replaceAll('_', ' ') ?? 'VIEW'}
          </Badge>
        }
        actions={
          <>
            <Button size="sm" onClick={onGeneratePlan} disabled={optimizing} className="font-semibold shadow-lg shadow-sky-500/20">
              <Shield className="h-3.5 w-3.5" /> {optimizing ? 'Generating...' : 'GENERATE OPTIMIZED EVACUATION PLAN'}
            </Button>
            {isSuperAdmin && (
              <Button variant="quantum" size="sm" onClick={() => onNavigate('quantum')}>
                <Atom className="h-3.5 w-3.5" /> Quantum Lab
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => onNavigate('simulation')}>
              <Flame className="h-3.5 w-3.5 text-amber-400" /> Simulate
            </Button>
            <Button variant="outline" size="sm" onClick={() => onNavigate('map')}>
              <MapIcon className="h-3.5 w-3.5" /> Full Map
            </Button>
          </>
        }
      />

      {/* CEO National / State / District Switcher */}
      {isSuperAdmin && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/35 bg-slate-950/90 px-3.5 py-2 text-xs">
          <span className="font-semibold text-sky-300 mr-1">ADMIN View Scope:</span>
          <select
            value={ceoStatePick}
            onChange={(e) => {
              setCeoStatePick(e.target.value)
              setCeoDistrictPick('ALL')
            }}
            className="h-8 rounded-md border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-100"
          >
            <option value="ALL">All 28 States &amp; 8 UTs (National Overview)</option>
            {ceoAvailableStates.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
          {ceoStatePick !== 'ALL' && (
            <select
              value={ceoDistrictPick}
              onChange={(e) => setCeoDistrictPick(e.target.value)}
              className="h-8 rounded-md border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-100"
            >
              <option value="ALL">All Districts in {ceoStatePick}</option>
              {ceoAvailableDistricts.map((dt) => (
                <option key={dt} value={dt}>{dt}</option>
              ))}
            </select>
          )}
          <Badge variant="secondary" className="ml-auto text-[10px]">
            {formatNumber(displaySettlementCount)} settlements · {formatNumber(displayShelterCount)} shelters · {formatNumber(displayDistrictCount)} districts · {formatNumber(displayRouteCount)} routes
          </Badge>
        </div>
      )}

      {/* Storm Advisory Hero Bar */}
      <div className="rounded-xl border border-amber-500/30 bg-gradient-to-r from-slate-900/95 via-slate-900/85 to-sky-950/50 p-4 backdrop-blur-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="destructive">
                <AlertTriangle className="h-2.5 w-2.5" /> {cycloneStatus?.current_position.category ?? 'Cyclone Advisory'}
              </Badge>
              <span className="text-xs font-semibold text-amber-300">
                {(() => {
                  const rawName = cycloneStatus?.cyclone_name ?? syncPlan?.scenario_name ?? 'Active Scenario'
                  const isOtherState = Boolean(scopedState && scopedState.toLowerCase() !== 'karnataka')
                  if (isOtherState && /karavali/i.test(rawName)) {
                    return `${scopedState} Coastal Cyclone Scenario (Demo)`
                  }
                  return rawName
                })()}
              </span>
              <Badge variant="secondary" className="text-[9px]">Jurisdiction: {placeLabel}</Badge>
            </div>
            <p className="text-xs text-slate-300 max-w-2xl">
              {cycloneStatus ? (
                <>
                  Position <strong>{cycloneStatus.current_position.lat.toFixed(2)}°N, {cycloneStatus.current_position.lng.toFixed(2)}°E</strong> ·
                  Moving <strong>{cycloneStatus.movement.direction_compass} @ {cycloneStatus.movement.speed_kmh} km/h</strong> ·{' '}
                  {scopedVillages.length} affected settlement(s) and {scopedShelters.length} shelter(s) tracked in <strong>{placeLabel}</strong>.
                  {cycloneStatus.landfall ? ` Est. landfall: ${cycloneStatus.landfall.region} (~${cycloneStatus.landfall.eta_label}).` : ''}
                </>
              ) : (
                <>Loading automatic cyclone track and exposure for {placeLabel}...</>
              )}
            </p>
            {cycloneStatus && (
              <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-slate-400">
                <span>Settlements in scope: <strong className="text-slate-200">{scopedVillages.length}</strong></span>
                <span>Shelters in scope: <strong className="text-slate-200">{scopedShelters.length}</strong></span>
                <span>Updated: <strong className="font-mono text-slate-200">{new Date(cycloneStatus.last_updated).toLocaleTimeString()}</strong></span>
                <button
                  type="button"
                  onClick={() => onNavigate('cyclone')}
                  className="cursor-pointer font-semibold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
                >
                  Open India Cyclone Tracker <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
            {[
              { icon: Wind, label: 'Peak Wind', val: `${cycloneStatus?.current_position.wind_kmh ?? 0} km/h`, color: 'text-sky-400' },
              { icon: Waves, label: 'Movement', val: cycloneStatus ? `${cycloneStatus.movement.direction_compass} ${cycloneStatus.movement.speed_kmh}k` : '—', color: 'text-cyan-400' },
              { icon: Gauge, label: 'Pressure', val: `${cycloneStatus?.current_position.pressure_hpa || '—'} hPa`, color: 'text-violet-400' },
              { icon: Clock, label: 'Landfall ETA', val: cycloneStatus?.landfall?.eta_label ?? 'None', color: 'text-red-400' },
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

      {/* KPI Row 1 */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          label={useNationalTotals ? (natStateRow ? `Population at Risk (${natStateRow.state})` : 'Population at Risk (All India)') : 'Population at Risk (Est.)'}
          value={formatNumber(totalPopulationAtRisk)}
          sub={useNationalTotals ? `Sum of ${natStateRow ? `${natStateRow.district_count} dist.` : `${nationalSummary!.total_entities} States & UTs`} · Evac demand: ${formatNumber(totalEvacTarget)}` : `Evac demand: ${formatNumber(totalEvacTarget)}`}
          icon={<Users className="h-4 w-4" />}
          accent="amber"
        />
        <StatCard
          label={useNationalTotals ? 'Assigned / Occupied (All)' : 'Assigned Evacuees'}
          value={formatNumber(totalEvacuated)}
          sub={useNationalTotals ? `${formatNumber(displayRouteCount)} national road segments` : `${scopedAllocations.length} active route(s)`}
          icon={<CheckCircle2 className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label={useNationalTotals ? 'Total Settlements' : 'Affected Settlements'}
          value={formatNumber(displaySettlementCount)}
          sub={useNationalTotals ? `Across ${formatNumber(displayDistrictCount)} verified districts` : `${criticalVillages} critical · ${highVillages} high risk`}
          icon={<MapPin className="h-4 w-4" />}
          accent={criticalVillages > 0 ? 'red' : 'amber'}
        />
        <StatCard
          label="Active Place Alerts"
          value={activeAlertCount}
          sub={`${shelterMetrics.fullHubs} full · ${shelterMetrics.closedHubs} closed`}
          icon={<BellRing className="h-4 w-4" />}
          accent={activeAlertCount > 0 ? 'red' : 'emerald'}
        />
        <div className="col-span-2 lg:col-span-1">
          <StatCard
            label={useNationalTotals ? 'Active Storm Completion' : 'Evacuation Completion'}
            value={`${coveragePct}%`}
            sub={
              useNationalTotals
                ? `${formatNumber(scenEvacuated)}/${formatNumber(scenEvacTarget)} (${scenUnassigned === 0 ? '0 unallocated' : `${formatNumber(scenUnassigned)} unalloc`})`
                : totalUnassigned > 0 ? `${formatNumber(totalUnassigned)} unallocated` : 'Demand covered'
            }
            icon={<Activity className="h-4 w-4" />}
            accent={coveragePct < 100 ? 'amber' : 'emerald'}
            footer={<Progress value={coveragePct} indicatorClassName={coveragePct < 100 ? 'bg-amber-400' : 'bg-emerald-400'} />}
          />
        </div>
      </div>

      {/* Shelter Capacity KPI Row 2 */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={useNationalTotals ? 'Total Shelters' : 'Shelters With Open Beds'}
          value={useNationalTotals ? formatNumber(displayShelterCount) : `${shelterMetrics.availHubs} / ${scopedShelters.length}`}
          sub={useNationalTotals ? `${shelterMetrics.availHubs} open in active storm · ${shelterMetrics.fullHubs} FULL` : `${shelterMetrics.fullHubs} RED (full) · ${shelterMetrics.closedHubs} GREY (closed)`}
          icon={<Home className="h-4 w-4" />}
          accent={shelterMetrics.availHubs === 0 && scopedShelters.length > 0 ? 'red' : 'emerald'}
        />
        <StatCard
          label={useNationalTotals ? 'Total Shelter Beds (Sum)' : 'Total Shelter Beds'}
          value={formatNumber(shelterMetrics.totalCap)}
          sub={`Scope: ${placeLabel}`}
          icon={<Shield className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label="Occupied Beds"
          value={formatNumber(shelterMetrics.totalOcc)}
          sub={`${occupancyPct}% utilization`}
          icon={<Users className="h-4 w-4" />}
          accent={occupancyPct >= 90 ? 'red' : occupancyPct >= 75 ? 'amber' : 'cyan'}
          footer={
            <Progress
              value={occupancyPct}
              indicatorClassName={occupancyPct >= 100 ? 'bg-red-500' : occupancyPct >= 75 ? 'bg-amber-400' : 'bg-emerald-400'}
            />
          }
        />
        <StatCard
          label="Available Beds"
          value={formatNumber(shelterMetrics.totalAvail)}
          sub={
            useNationalTotals && !natStateRow
              ? `Food short: ${formatNumber(nationalSummary!.totals.food_shortage_meals)} · Water short: ${formatNumber(nationalSummary!.totals.water_shortage_liters)} L`
              : `Food: ${formatNumber(scopedFoodReq)} meals · Water: ${formatNumber(scopedWaterReq)} L`
          }
          icon={<ShieldAlert className="h-4 w-4" />}
          accent={shelterMetrics.totalAvail === 0 && scopedShelters.length > 0 ? 'red' : 'emerald'}
        />
      </div>

      {/* Scoped AI / Optimization Recommendations */}
      <RecommendationsPanel
        recommendations={scopedRecommendations}
        completion={completionMetrics}
        compact
      />

      {/* Charts Row: Full-Height Population Distribution + Evacuation Status */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between space-y-0 pb-4">
            <div>
              <CardTitle>Population Distribution — {placeLabel}</CardTitle>
              <CardDescription className="mt-1.5 leading-relaxed">
                Complete settlement &amp; district names ({scopedVillages.length} tracked). District baselines use{' '}
                <strong className="text-sky-300">Census of India 2011 (Historical Baseline)</strong> — not current live population.
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('villages')} className="shrink-0">
              Settlement Registry <ArrowRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="pt-0 space-y-5">
            {populationChartData.length === 0 ? (
              <div className="h-[450px] flex items-center justify-center text-xs text-slate-400">
                No exposed settlements in {placeLabel} for the current cyclone scenario.
              </div>
            ) : (
              <>
                <div
                  className="w-full"
                  style={{ height: Math.max(460, populationChartData.length * 40 + 52) }}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={populationChartData}
                      layout="vertical"
                      margin={{ top: 10, right: 28, left: 10, bottom: 38 }}
                      barGap={4}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fill: '#cbd5e1', fontSize: 11 }}
                        axisLine={{ stroke: '#334155' }}
                        tickLine={false}
                        label={{
                          value: 'Population / Evacuation Demand (Persons)',
                          position: 'insideBottom',
                          offset: -22,
                          fill: '#94a3b8',
                          fontSize: 12,
                        }}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={210}
                        tick={{ fill: '#e2e8f0', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        interval={0}
                      />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null
                          const d = payload[0]?.payload as (typeof populationChartData)[number]
                          return (
                            <div className="rounded-lg border border-slate-700 bg-slate-950/95 p-3 text-xs shadow-xl space-y-1 max-w-xs">
                              <div className="font-bold text-white">{d.fullName}</div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-slate-400">Auto Cyclone Risk:</span>
                                <strong style={{ color: d.riskColor }}>{d.riskLevel}</strong>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-slate-400">Est. Settlement Pop:</span>
                                <strong className="font-mono text-slate-100">{formatNumber(d.population)}</strong>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-slate-400">Evacuation Demand:</span>
                                <strong className="font-mono text-sky-300">{formatNumber(d.evacTarget)}</strong>
                              </div>
                              {d.districtCensus2011 !== null && (
                                <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-800">
                                  <span className="text-slate-400">District Census {d.censusYear}:</span>
                                  <strong className="font-mono text-amber-200">{formatNumber(d.districtCensus2011)}</strong>
                                </div>
                              )}
                              {d.formula && (
                                <div className="text-[10px] font-mono text-slate-400 pt-0.5">Formula: {d.formula}</div>
                              )}
                              <div className="text-[10px] text-slate-500">{d.populationSource}</div>
                            </div>
                          )
                        }}
                      />
                      <Bar dataKey="population" name="Est. Population" radius={[0, 4, 4, 0]} barSize={13}>
                        {populationChartData.map((d) => (
                          <Cell key={d.fullName} fill={d.riskColor} fillOpacity={0.85} />
                        ))}
                      </Bar>
                      <Bar dataKey="evacTarget" name="Evacuation Demand" fill="#38bdf8" radius={[0, 4, 4, 0]} barSize={13} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Separated Legend Container Completely Below Chart */}
                <div className="rounded-lg border border-slate-800/90 bg-slate-950/75 px-4 py-3 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Chart Color Legend (Bar 1 = Settlement Risk · Bar 2 = Evacuation Demand)
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-sm bg-emerald-500" /> Green: Low Risk / Available
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-sm bg-yellow-500" /> Yellow: Moderate Risk
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-sm bg-orange-500" /> Orange: High Risk
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-sm bg-red-500" /> Red: Very High Risk / Critical
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-sm bg-sky-400" /> Blue: Evacuation Demand (Persons)
                    </span>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-4 flex flex-col">
          <CardHeader className="pb-2">
            <CardTitle>Evacuation Status Breakdown — {scopedState ?? '28 States & 8 UTs'}</CardTitle>
            <CardDescription>Live allocation vs. shortage for {formatNumber(totalEvacTarget)} evacuees.</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between gap-4">
            {statusChartData.length === 0 ? (
              <div className="flex-1 min-h-[280px] flex items-center justify-center text-xs text-slate-400">
                No evacuation demand active in {placeLabel}.
              </div>
            ) : (
              <>
                <div className="flex-1 min-h-[280px] w-full flex items-center justify-center">
                  <ResponsiveContainer width="100%" height={280}>
                    <PieChart>
                      <Pie
                        data={statusChartData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={62}
                        outerRadius={98}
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
                <div className="space-y-2 mt-1">
                  {statusChartData.map((s) => (
                    <div
                      key={s.name}
                      className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2 text-slate-200">
                        <span className="h-3 w-3 rounded-full" style={{ background: s.color }} />
                        {s.name}
                      </span>
                      <span className="font-mono font-semibold text-white">{formatNumber(s.value)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Shelter Occupancy Chart + Jurisdiction-Scoped Live Coastal Map Preview */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-6">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Shelter Occupancy Chart — {placeLabel}</CardTitle>
              <CardDescription className="mt-1">Occupied beds vs. strictly clamped available beds (never negative).</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('shelters')}>
              Manage <ArrowRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="pt-0 space-y-5">
            {shelterChartData.length === 0 ? (
              <div className="h-[380px] flex items-center justify-center text-xs text-slate-400">
                No shelters active in {placeLabel} for this scenario.
              </div>
            ) : (
              <>
                <div style={{ height: Math.max(400, shelterChartData.length * 36 + 52) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={shelterChartData}
                      layout="vertical"
                      margin={{ top: 10, right: 24, left: 10, bottom: 38 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fill: '#cbd5e1', fontSize: 11 }}
                        axisLine={{ stroke: '#334155' }}
                        tickLine={false}
                        label={{ value: 'Shelter Capacity (Beds)', position: 'insideBottom', offset: -22, fill: '#94a3b8', fontSize: 12 }}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={195}
                        tick={{ fill: '#e2e8f0', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        interval={0}
                      />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        labelFormatter={(_lbl, payload) => String(payload?.[0]?.payload?.fullName ?? _lbl)}
                        formatter={(val, name) => [`${formatNumber(Number(val ?? 0))} beds`, name]}
                      />
                      <Bar dataKey="occupied" stackId="a" name="Occupied Beds" fill="#f97316" barSize={18} />
                      <Bar dataKey="available" stackId="a" name="Available Beds" fill="#10b981" radius={[0, 4, 4, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-slate-950/75 px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-200">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-sm bg-orange-500" /> Orange: Occupied Beds (High load)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-sm bg-emerald-500" /> Green: Available Beds (Open, clamped ≥ 0)
                  </span>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-6 overflow-hidden flex flex-col">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle>Live Coastal Map Preview — {placeLabel}</CardTitle>
              <CardDescription>
                {isSuperAdmin && nationalMapData && ceoStatePick === 'ALL'
                  ? `All-India Canvas: ${formatNumber(nationalMapData.shelters_count)} shelters & ${formatNumber(nationalMapData.routes_count)} routes across ${nationalMapData.states_count} States & ${nationalMapData.ut_count} UTs.`
                  : "Auto-focused on your authority's place with settlements, shelters & routes."}
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('map')}>
              Full Map <ArrowRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="p-3 pt-1 flex-1 flex flex-col min-h-[430px]">
            <div className="flex-1 w-full min-h-[420px]">
              {cycloneStatus ? (
                <IndiaCycloneMap
                  status={cycloneStatus}
                  syncPlan={syncPlan}
                  stateBoundaries={stateBoundaries}
                  districtBoundaries={districtBoundaries}
                  minHeight="100%"
                  evacuationMode
                  focusState={scopedState ?? 'ALL'}
                  roadRoutesMap={roadRoutesMap}
                  selectedRouteKey={selectedIndiaRouteKey}
                  onSelectRouteKey={onSelectIndiaRouteKey}
                  nationalMapData={isSuperAdmin ? nationalMapData : null}
                />
              ) : (
                <div className="h-full min-h-[420px] flex items-center justify-center text-xs text-slate-400">
                  Loading live map for {placeLabel}...
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ADMIN All-India 36-State & UT Summed Performance */}
      {isSuperAdmin && statePerfData.length > 0 && (
        <Card className="border-sky-500/30">
          <CardHeader className="pb-3">
            <CardTitle>State- &amp; UT-Wise National Totals ({statePerfData.length} Entities — ADMIN View)</CardTitle>
            <CardDescription className="mt-1">
              Summed occupied shelter beds vs. unmet evacuation demand across all 28 States &amp; 8 Union Territories (752 verified districts · demo baseline).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 pt-1">
            <div className="max-h-[620px] overflow-y-auto pr-1">
              <div style={{ height: Math.max(400, statePerfData.length * 32 + 54) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={statePerfData} layout="vertical" margin={{ top: 10, right: 24, left: 12, bottom: 38 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                    <XAxis type="number" tick={{ fill: '#cbd5e1', fontSize: 11 }} axisLine={{ stroke: '#334155' }} tickLine={false} label={{ value: 'Persons / Beds', position: 'insideBottom', offset: -22, fill: '#94a3b8', fontSize: 12 }} />
                    <YAxis type="category" dataKey="name" width={235} tick={{ fill: '#e2e8f0', fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      labelFormatter={(_lbl, payload) => String(payload?.[0]?.payload?.fullName ?? _lbl)}
                      formatter={(val, name) => [`${formatNumber(Number(val ?? 0))} persons`, name]}
                    />
                    <Bar dataKey="assigned" stackId="s" name="Occupied / Assigned Beds" fill="#10b981" barSize={16} />
                    <Bar dataKey="unassigned" stackId="s" name="Unallocated Demand Gap" fill="#ef4444" radius={[0, 4, 4, 0]} barSize={16} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="rounded-lg border border-slate-800/90 bg-slate-950/75 px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-emerald-500" /> Green: Occupied / assigned shelter beds
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-red-500" /> Red: Unallocated evacuation demand gap
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Live Feeds: Scoped Emergency Alerts + Activity */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-red-400" />
                Recent Emergency Alerts — {placeLabel}
              </CardTitle>
              <Badge variant={activeAlertCount > 0 ? 'destructive' : 'success'}>
                {activeAlertCount} active
              </Badge>
            </div>
            <CardDescription>Scoped to {placeLabel} from cyclone risk, bed status engine &amp; relief shortages.</CardDescription>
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
            <CardDescription>Live audit feed of solver runs, overrides, scenario switches &amp; Qiskit runs.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 max-h-[290px] overflow-y-auto pr-1">
            {activityLog.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">Waiting for first optimization event...</p>
            ) : (
              activityLog.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border border-slate-800/80 bg-slate-950/60 px-2.5 py-2 text-xs flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100 truncate">{ev.title}</div>
                    <div className="text-[11px] text-slate-400 truncate">{ev.detail}</div>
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
