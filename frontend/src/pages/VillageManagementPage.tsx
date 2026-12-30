import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Lock, MapPin, Search, ShieldCheck, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { PageHeader, StatCard } from '@/components/ui/stat-card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  fetchNationalCollectionApi,
  fetchNationalSummaryApi,
  fetchScopedDistrictsApi,
  type AuthUser,
  type NationalSettlementItem,
  type NationalSummaryPayload,
  type ScopedDistrictItem,
} from '@/lib/auth'
import { postAdminOverride } from '@/lib/api'
import { ALL_CORRIDOR_STATES } from '@/lib/placeCorridors'
import type { OptimizationPlan, SynchronizedPlanPayload, SyncVillageRecord, Village } from '@/lib/types'
import { formatNumber } from '@/lib/utils'

interface VillageManagementPageProps {
  villages: Village[]
  plan: OptimizationPlan
  syncPlan: SynchronizedPlanPayload | null
  authToken?: string | null
  authUser?: AuthUser | null
  onSyncPlanUpdated?: (nextPlan: SynchronizedPlanPayload) => void
  onUpdateVillage?: (id: string, patch: Partial<Village>) => void
  onAddVillage?: (village: Village) => void
  onDeleteVillage?: (id: string) => void
}

type AutoRisk = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW'

const RISK_BADGE: Record<AutoRisk, 'destructive' | 'warning' | 'default' | 'success'> = {
  CRITICAL: 'destructive',
  HIGH: 'warning',
  MODERATE: 'default',
  LOW: 'success',
}

function normalizeRisk(raw?: string): AutoRisk {
  const up = (raw ?? 'LOW').toUpperCase()
  if (up === 'VERY HIGH' || up === 'CRITICAL') return 'CRITICAL'
  if (up === 'HIGH') return 'HIGH'
  if (up === 'MODERATE') return 'MODERATE'
  return 'LOW'
}

export function VillageManagementPage({
  syncPlan,
  authToken = null,
  authUser = null,
  onSyncPlanUpdated,
}: VillageManagementPageProps) {
  const [search, setSearch] = useState('')
  const [riskFilter, setRiskFilter] = useState<'ALL' | AutoRisk>('ALL')
  const [stateFilter, setStateFilter] = useState<string>('ALL')
  const [districtFilter, setDistrictFilter] = useState<string>('ALL')
  const [adminDatasetMode, setAdminDatasetMode] = useState<'national' | 'active'>('national')
  const [natOffset, setNatOffset] = useState(0)
  const [natTotal, setNatTotal] = useState(0)
  const [natItems, setNatItems] = useState<NationalSettlementItem[]>([])
  const [natSummary, setNatSummary] = useState<NationalSummaryPayload | null>(null)
  const [natLoading, setNatLoading] = useState(false)
  const [allDistrictsCatalog, setAllDistrictsCatalog] = useState<ScopedDistrictItem[]>([])

  // Admin Override modal state (for correcting verified population ONLY — never manual risk!)
  const [overrideTarget, setOverrideTarget] = useState<SyncVillageRecord | null>(null)
  const [overridePop, setOverridePop] = useState('')
  const [overrideReason, setOverrideReason] = useState('')
  const [overrideBusy, setOverrideBusy] = useState(false)
  const [overrideMsg, setOverrideMsg] = useState<string | null>(null)
  const [overrideErr, setOverrideErr] = useState<string | null>(null)

  const canAdminOverride = Boolean(
    authUser && ['SUPER_ADMIN', 'STATE_AUTHORITY', 'DISTRICT_AUTHORITY'].includes(authUser.role),
  )

  const isSuperAdmin = !authUser || authUser.role === 'SUPER_ADMIN'
  const scopedState = isSuperAdmin ? null : (authUser?.state ?? null)
  const scopedDistrict = isSuperAdmin ? null : (authUser?.district ?? null)
  const useNationalMode = Boolean(authToken && adminDatasetMode === 'national')

  // Load ALL authorized districts from backend (752 for ADMIN; strictly state/district scoped for others)
  useEffect(() => {
    if (!authToken) return
    let active = true
    const stParam = isSuperAdmin && stateFilter !== 'ALL' ? stateFilter : undefined
    void fetchScopedDistrictsApi(authToken, stParam)
      .then((res) => {
        if (active) setAllDistrictsCatalog(res.districts)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [authToken, isSuperAdmin, stateFilter])

  // Load ALL 28 States & 8 UTs summary totals for ADMIN only (non-ADMIN uses their state/district rows)
  useEffect(() => {
    if (!useNationalMode || !authToken || !isSuperAdmin) return
    let active = true
    ;(async () => {
      try {
        const res = await fetchNationalSummaryApi(authToken)
        if (active) setNatSummary(res)
      } catch {
        // ignore transient error
      }
    })()
    return () => {
      active = false
    }
  }, [useNationalMode, authToken, isSuperAdmin])

  useEffect(() => {
    if (!useNationalMode || !authToken) return
    let active = true
    const effState = isSuperAdmin ? (stateFilter !== 'ALL' ? stateFilter : undefined) : (scopedState ?? undefined)
    const effDistrict = scopedDistrict ?? (districtFilter !== 'ALL' ? districtFilter : undefined)
    const t = window.setTimeout(() => {
      setNatLoading(true)
      void fetchNationalCollectionApi<NationalSettlementItem>(authToken, 'settlements', {
        state: effState,
        district: effDistrict,
        limit: effState ? 250 : 100,
        offset: natOffset,
      })
        .then((res) => {
          if (!active) return
          setNatItems(res.items)
          setNatTotal(res.total)
        })
        .catch(() => {})
        .finally(() => {
          if (active) setNatLoading(false)
        })
    }, 0)
    return () => {
      active = false
      window.clearTimeout(t)
    }
  }, [useNationalMode, authToken, isSuperAdmin, scopedState, scopedDistrict, stateFilter, districtFilter, natOffset])

  const placeLabel = scopedDistrict
    ? `${scopedDistrict}, ${scopedState}`
    : scopedState
      ? scopedState
      : useNationalMode
        ? stateFilter !== 'ALL'
          ? stateFilter
          : 'All 28 States & 8 UTs'
        : 'Active Cyclone States'

  const syncedVillages = useMemo<SyncVillageRecord[]>(() => {
    if (useNationalMode) {
      return natItems.map((it) => ({
        id: it.id,
        name: it.name,
        state: it.state,
        district: it.district,
        lat: it.lat,
        lng: it.lng,
        is_coastal: it.is_coastal,
        estimated_population: it.estimated_population,
        estimated_children: Math.round(it.vulnerable_population * 0.6),
        estimated_elderly: Math.round(it.vulnerable_population * 0.4),
        estimated_disabled: null,
        estimated_evac_requirement: it.evacuation_demand,
        cyclone_exposure_level: it.risk_level as SyncVillageRecord['cyclone_exposure_level'],
        risk_category: normalizeRisk(it.risk_level),
        flood_exposure: it.flood_risk as SyncVillageRecord['flood_exposure'],
        evacuation_priority: it.risk_level === 'VERY HIGH' ? 1 : it.risk_level === 'HIGH' ? 2 : it.risk_level === 'MODERATE' ? 3 : 4,
        distance_to_track_km: 0,
        data_badge: 'DEMO DATA',
        is_verified_override: false,
        is_official_warning: false,
        source_category: 'synthetic_demo',
        estimation_method: 'All-India 752-district reproducible synthetic dataset',
        last_updated: it.last_updated,
      }))
    }
    return (syncPlan?.villages ?? []).filter((v) => {
      if (isSuperAdmin) return true
      if (scopedState && v.state.toLowerCase() !== scopedState.toLowerCase()) return false
      if (scopedDistrict && v.district.toLowerCase() !== scopedDistrict.toLowerCase()) return false
      return true
    })
  }, [useNationalMode, natItems, syncPlan?.villages, isSuperAdmin, scopedState, scopedDistrict])

  const availableStates = useMemo(
    () =>
      isSuperAdmin
        ? useNationalMode
          ? ALL_CORRIDOR_STATES
          : Array.from(new Set((syncPlan?.villages ?? []).map((v) => v.state))).sort()
        : [],
    [isSuperAdmin, useNationalMode, syncPlan?.villages],
  )

  const availableDistricts = useMemo(() => {
    if (allDistrictsCatalog.length > 0) {
      return Array.from(new Set(allDistrictsCatalog.map((d) => d.district))).sort()
    }
    return Array.from(
      new Set(
        syncedVillages
          .filter((v) => stateFilter === 'ALL' || v.state === stateFilter)
          .map((v) => v.district),
      ),
    ).sort()
  }, [allDistrictsCatalog, syncedVillages, stateFilter])

  const filteredSynced = useMemo(() => {
    const q = search.trim().toLowerCase()
    return syncedVillages.filter((v) => {
      const risk = normalizeRisk(v.risk_category ?? v.cyclone_exposure_level)
      const matchRisk = riskFilter === 'ALL' || risk === riskFilter
      const matchState = stateFilter === 'ALL' || v.state === stateFilter
      const matchDistrict = districtFilter === 'ALL' || v.district === districtFilter
      const matchQuery =
        !q ||
        v.name.toLowerCase().includes(q) ||
        v.district.toLowerCase().includes(q) ||
        v.state.toLowerCase().includes(q)
      return matchRisk && matchState && matchDistrict && matchQuery
    })
  }, [syncedVillages, search, riskFilter, stateFilter, districtFilter])

  const natStateStat =
    useNationalMode && natSummary && stateFilter !== 'ALL'
      ? natSummary.by_state.find((s) => s.state === stateFilter) ?? null
      : null
  const totalPop = useNationalMode && natSummary
    ? (natStateStat ? natStateStat.estimated_population : natSummary.totals.estimated_population)
    : syncedVillages.reduce((s, v) => s + v.estimated_population, 0)
  const totalTarget = useNationalMode && natSummary
    ? (natStateStat ? natStateStat.evacuation_demand : natSummary.totals.evacuation_demand)
    : syncedVillages.reduce((s, v) => s + v.estimated_evac_requirement, 0)
  const criticalCount = syncedVillages.filter(
    (v) => normalizeRisk(v.risk_category ?? v.cyclone_exposure_level) === 'CRITICAL',
  ).length
  const totalVuln = useNationalMode && natSummary
    ? Math.round(totalPop * 0.35)
    : syncedVillages.reduce(
        (s, v) => s + (v.estimated_children ?? 0) + (v.estimated_elderly ?? 0),
        0,
      )

  const submitPopulationOverride = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!overrideTarget || !authToken || !syncPlan) return
    setOverrideBusy(true)
    setOverrideErr(null)
    setOverrideMsg(null)
    try {
      const res = await postAdminOverride(authToken, {
        entity_type: 'village',
        entity_id: overrideTarget.id,
        field: 'estimated_population',
        value: Math.max(0, Number(overridePop) || 0),
        reason: overrideReason.trim(),
        state: overrideTarget.state,
        district: overrideTarget.district,
        scenario_id: syncPlan.scenario_id,
      })
      onSyncPlanUpdated?.(res.plan)
      setOverrideMsg(
        `Verified override logged for ${overrideTarget.name}: ${res.override.previous_value} → ${res.override.updated_value} (Reason: ${res.override.reason}).`,
      )
      setOverrideTarget(null)
      setOverrideReason('')
    } catch (err) {
      setOverrideErr(err instanceof Error ? err.message : 'Unable to apply verified override.')
    } finally {
      setOverrideBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Automatic Settlement Registry — ${placeLabel}`}
        description={
          useNationalMode
            ? `All-India ADMIN registry covering all 28 States, 8 UTs & 752 verified districts (${formatNumber(natTotal)} matching settlements · demo dataset).`
            : 'Geographically accurate settlements matched strictly to your jurisdiction and the active cyclone scenario. Risk levels are calculated automatically — manual risk dropdowns are removed.'
        }
        badge={
          <Badge variant={syncPlan?.is_demo_mode ? 'warning' : 'success'}>
            {useNationalMode ? 'ALL INDIA · 36 STATES & UTs' : syncPlan?.is_demo_mode ? 'DEMO ESTIMATE / AUTO RISK' : 'OFFICIAL + AUTO RISK'}
          </Badge>
        }
        actions={
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setAdminDatasetMode('national')
                setNatOffset(0)
              }}
              className={`cursor-pointer rounded-md px-2.5 py-1 font-medium ${
                adminDatasetMode === 'national' ? 'bg-sky-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
              }`}
            >
              {isSuperAdmin ? 'All 36 States & UTs' : `All Districts (${availableDistricts.length || 'State'})`}
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminDatasetMode('active')
                setStateFilter('ALL')
                setDistrictFilter('ALL')
              }}
              className={`cursor-pointer rounded-md px-2.5 py-1 font-medium ${
                adminDatasetMode === 'active' ? 'bg-amber-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
              }`}
            >
              Active Cyclone Storm
            </button>
          </div>
        }
      />

      {overrideMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{overrideMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Estimated Population"
          value={formatNumber(totalPop)}
          sub={`Scope: ${placeLabel}`}
          icon={<Users className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label="Est. Evacuation Demand"
          value={formatNumber(totalTarget)}
          sub="Auto-derived from exposure"
          icon={<MapPin className="h-4 w-4" />}
          accent="amber"
        />
        <StatCard
          label="Critical Settlements"
          value={criticalCount}
          sub="Automatically flagged by track & wind"
          icon={<AlertTriangle className="h-4 w-4" />}
          accent="red"
        />
        <StatCard
          label="Vulnerable (Est.)"
          value={formatNumber(totalVuln)}
          sub="Children + elderly estimates"
          icon={<Users className="h-4 w-4" />}
          accent="violet"
        />
      </div>

      {/* Automatic risk notice */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-2 text-[11px] text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <Lock className="h-3.5 w-3.5 text-sky-400" />
          Risk levels are strictly <strong>read-only &amp; automatic</strong> (no manual risk dropdowns). Official IMD warnings are shown separately from internal demo risk estimates.
        </span>
        {syncPlan && (
          <span className="font-mono text-[10px] text-slate-400">
            Scenario: <strong className="text-sky-300">{syncPlan.scenario_name}</strong> · v{syncPlan.sync_version}
          </span>
        )}
      </div>

      {/* Census 2011 Historical Baseline Banner */}
      <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-sky-100">
        <span>
          <strong>Population Source:</strong>{' '}
          <a
            href="https://censusindia.gov.in/census.website/data/population-finder"
            target="_blank"
            rel="noreferrer"
            className="underline text-sky-300 hover:text-sky-200"
          >
            Census of India 2011
          </a>{' '}
          district baselines (<strong>Historical Baseline — Not Current Live Population</strong>).{' '}
          Andhra Pradesh (<code>IN-AP</code>) &amp; Telangana (<code>IN-TG</code>) are maintained separately.
        </span>
        {syncPlan?.census_summary && (
          <span className="font-mono text-[10px] text-sky-300">
            {syncPlan.census_summary.record_count} verified district baselines cached · Year {syncPlan.census_summary.census_year}
          </span>
        )}
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3">
          <div>
            <CardTitle>
              Settlement Registry — {placeLabel} ({useNationalMode ? `${formatNumber(filteredSynced.length)} of ${formatNumber(natTotal)}` : filteredSynced.length})
            </CardTitle>
            <CardDescription>
              Real district-matched coastal &amp; inland settlements. Population counts are labelled estimates unless verified by an authorized administrator with audit reason.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search settlement or district..."
                className="pl-8 w-52"
              />
            </div>
            {isSuperAdmin && availableStates.length > 1 && (
              <select
                value={stateFilter}
                onChange={(e) => {
                  setStateFilter(e.target.value)
                  setDistrictFilter('ALL')
                  setNatOffset(0)
                }}
                className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
              >
                <option value="ALL">
                  {useNationalMode ? `All 36 States & UTs` : `All Active States (${availableStates.length})`}
                </option>
                {availableStates.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            )}
            {useNationalMode && natTotal > (isSuperAdmin && stateFilter === 'ALL' ? 100 : 250) && (
              <div className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-300">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[10px]"
                  disabled={natOffset === 0 || natLoading}
                  onClick={() =>
                    setNatOffset((o) => Math.max(0, o - (isSuperAdmin && stateFilter === 'ALL' ? 100 : 250)))
                  }
                >
                  Prev
                </Button>
                <span>
                  {natOffset + 1}–{Math.min(natTotal, natOffset + (isSuperAdmin && stateFilter === 'ALL' ? 100 : 250))} / {formatNumber(natTotal)}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[10px]"
                  disabled={natOffset + (isSuperAdmin && stateFilter === 'ALL' ? 100 : 250) >= natTotal || natLoading}
                  onClick={() => setNatOffset((o) => o + (isSuperAdmin && stateFilter === 'ALL' ? 100 : 250))}
                >
                  Next
                </Button>
              </div>
            )}
            {availableDistricts.length > 1 && (
              <select
                value={districtFilter}
                onChange={(e) => {
                  setDistrictFilter(e.target.value)
                  setNatOffset(0)
                }}
                className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100 max-w-[230px]"
                aria-label={`Districts in ${placeLabel}`}
              >
                <option value="ALL">All Districts in {scopedState ?? (stateFilter !== 'ALL' ? stateFilter : 'India')} ({availableDistricts.length})</option>
                {availableDistricts.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            )}
            <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-950 p-0.5">
              {(['ALL', 'CRITICAL', 'HIGH', 'MODERATE', 'LOW'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setRiskFilter(tier)}
                  className={`cursor-pointer rounded-md px-2 py-1 text-[10px] font-medium transition-colors ${
                    riskFilter === tier
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {filteredSynced.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No exposed settlements match {placeLabel} under the current cyclone scenario / filter.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Settlement</TableHead>
                  <TableHead>State / District</TableHead>
                  <TableHead>Auto Risk</TableHead>
                  <TableHead>Data Source</TableHead>
                  <TableHead className="text-right">Track Dist</TableHead>
                  <TableHead className="text-right">Population</TableHead>
                  <TableHead className="text-right">Evac Demand</TableHead>
                  <TableHead className="text-right">Priority</TableHead>
                  {canAdminOverride && <TableHead className="text-right">Admin</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSynced.map((sv) => {
                  const risk = normalizeRisk(sv.risk_category ?? sv.cyclone_exposure_level)
                  return (
                    <TableRow key={sv.id}>
                      <TableCell>
                        <div className="font-semibold text-slate-100">{sv.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {sv.lat.toFixed(4)}°N, {sv.lng.toFixed(4)}°E · {sv.is_coastal ? 'Coastal' : 'Inland'}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-200">
                        <div className="font-medium">{sv.state}</div>
                        <div className="text-[10px] text-slate-400">{sv.district}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={RISK_BADGE[risk]}>{risk}</Badge>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Flood: {sv.flood_exposure} {typeof sv.exposure_score === 'number' ? `· ${sv.exposure_score}/100` : ''}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            sv.is_verified_override
                              ? 'success'
                              : sv.is_official_warning
                                ? 'default'
                                : 'warning'
                          }
                          className="text-[9px]"
                        >
                          {sv.data_badge ?? (sv.is_verified_override ? 'VERIFIED ADMIN' : 'DEMO ESTIMATE')}
                        </Badge>
                        {sv.is_official_warning && sv.official_warning_level && (
                          <div className="text-[9px] text-sky-300 mt-0.5">IMD: {sv.official_warning_level}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono text-[11px] text-slate-300">
                        {sv.distance_to_track_km} km
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        <div className="font-semibold text-slate-100">{formatNumber(sv.estimated_population)}</div>
                        <div className="text-[9px] text-slate-500">
                          C:{formatNumber(sv.estimated_children)} E:{formatNumber(sv.estimated_elderly)}
                        </div>
                        {sv.district_census_2011_pop ? (
                          <div className="text-[9px] text-amber-300/90 mt-0.5">
                            Dist. {sv.census_year ?? 2011}: {formatNumber(sv.district_census_2011_pop)}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        <div className="font-bold text-sky-300">{formatNumber(sv.estimated_evac_requirement)}</div>
                        {sv.evacuation_formula && (
                          <div className="text-[9px] text-slate-500">{sv.evacuation_formula}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono text-slate-200">
                        P{sv.evacuation_priority}
                      </TableCell>
                      {canAdminOverride && (
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[10px]"
                            onClick={() => {
                              setOverrideTarget(sv)
                              setOverridePop(String(sv.estimated_population))
                              setOverrideReason('')
                              setOverrideErr(null)
                            }}
                          >
                            <ShieldCheck className="h-3 w-3" /> Verify Pop
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Audited Admin Override Modal */}
      {overrideTarget && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs">
          <Card className="w-full max-w-md border-sky-500/45 shadow-2xl">
            <CardHeader>
              <CardTitle className="text-base">Admin Verified Population Correction</CardTitle>
              <CardDescription>
                {overrideTarget.name} ({overrideTarget.district}, {overrideTarget.state}). Risk level remains strictly automatic. All changes are audit-logged.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={submitPopulationOverride} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Verified Population Count</label>
                  <Input
                    type="number"
                    min={0}
                    max={500000}
                    value={overridePop}
                    onChange={(e) => setOverridePop(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Verification Reason (Required for Audit Log)</label>
                  <Input
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="e.g., District census register update 2026"
                    required
                    minLength={3}
                  />
                </div>
                {overrideErr && (
                  <div className="rounded border border-red-500/45 bg-red-950/35 px-2.5 py-1.5 text-red-200">
                    {overrideErr}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <Button type="button" variant="outline" size="sm" onClick={() => setOverrideTarget(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={overrideBusy || !authToken}>
                    {overrideBusy ? 'Saving...' : 'Save & Recalculate'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
