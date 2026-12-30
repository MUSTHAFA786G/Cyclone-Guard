import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, HeartPulse, Search, Shield, ShieldCheck } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { PageHeader, StatCard } from '@/components/ui/stat-card'
import {
  fetchNationalCollectionApi,
  fetchNationalSummaryApi,
  type AuthUser,
  type NationalShelterItem,
  type NationalSummaryPayload,
} from '@/lib/auth'
import { postAdminOverride } from '@/lib/api'
import { ALL_CORRIDOR_STATES } from '@/lib/placeCorridors'
import { getBedStatus } from '@/lib/shelterStatus'
import type { OptimizationPlan, Shelter, SynchronizedPlanPayload, SyncShelterRecord } from '@/lib/types'
import { formatNumber, makeUniqueChartLabels } from '@/lib/utils'

interface ShelterManagementPageProps {
  shelters: Shelter[]
  plan: OptimizationPlan
  syncPlan: SynchronizedPlanPayload | null
  capacityOverrides: Record<string, number>
  authToken?: string | null
  authUser?: AuthUser | null
  onSyncPlanUpdated?: (nextPlan: SynchronizedPlanPayload) => void
  onUpdateCapacity?: (shelterId: string, capacity: number) => void
  onToggleAmenity?: (shelterId: string, key: 'has_medical' | 'has_generator' | 'has_water_plant') => void
  onAddShelter?: (shelter: Shelter) => void
  onResetOverrides?: () => void
}

export function ShelterManagementPage({
  syncPlan,
  authToken = null,
  authUser = null,
  onSyncPlanUpdated,
}: ShelterManagementPageProps) {
  const [search, setSearch] = useState('')
  const [stateFilter, setStateFilter] = useState<string>('ALL')
  const [districtFilter, setDistrictFilter] = useState<string>('ALL')
  const [adminDatasetMode, setAdminDatasetMode] = useState<'national' | 'active'>('national')
  const [natOffset, setNatOffset] = useState(0)
  const [natTotal, setNatTotal] = useState(0)
  const [natItems, setNatItems] = useState<NationalShelterItem[]>([])
  const [natSummary, setNatSummary] = useState<NationalSummaryPayload | null>(null)
  const [natLoading, setNatLoading] = useState(false)

  // Admin Override modal state (capacity / verified occupancy / operational status)
  const [overrideTarget, setOverrideTarget] = useState<SyncShelterRecord | null>(null)
  const [ovField, setOvField] = useState<'capacity' | 'verified_occupancy' | 'operational_status'>('verified_occupancy')
  const [ovValue, setOvValue] = useState('')
  const [ovReason, setOvReason] = useState('')
  const [ovBusy, setOvBusy] = useState(false)
  const [ovMsg, setOvMsg] = useState<string | null>(null)
  const [ovErr, setOvErr] = useState<string | null>(null)

  const canAdminOverride = Boolean(
    authUser && ['SUPER_ADMIN', 'STATE_AUTHORITY', 'DISTRICT_AUTHORITY'].includes(authUser.role),
  )

  const isSuperAdmin = !authUser || authUser.role === 'SUPER_ADMIN'
  const scopedState = isSuperAdmin ? null : (authUser?.state ?? null)
  const scopedDistrict = isSuperAdmin ? null : (authUser?.district ?? null)
  const useNationalMode = Boolean(isSuperAdmin && authToken && adminDatasetMode === 'national')

  useEffect(() => {
    if (!useNationalMode || !authToken) return
    let active = true
    void fetchNationalSummaryApi(authToken)
      .then((res) => {
        if (active) setNatSummary(res)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [useNationalMode, authToken])

  useEffect(() => {
    if (!useNationalMode || !authToken) return
    let active = true
    const t = window.setTimeout(() => {
      setNatLoading(true)
      void fetchNationalCollectionApi<NationalShelterItem>(authToken, 'shelters', {
        state: stateFilter !== 'ALL' ? stateFilter : undefined,
        district: districtFilter !== 'ALL' ? districtFilter : undefined,
        limit: stateFilter !== 'ALL' ? 250 : 100,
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
  }, [useNationalMode, authToken, stateFilter, districtFilter, natOffset])

  const placeLabel = scopedDistrict
    ? `${scopedDistrict}, ${scopedState}`
    : scopedState
      ? scopedState
      : useNationalMode
        ? stateFilter !== 'ALL'
          ? stateFilter
          : 'All 28 States & 8 UTs'
        : 'Active Cyclone States'

  const syncedShelters = useMemo<SyncShelterRecord[]>(() => {
    if (useNationalMode) {
      return natItems.map((sh) => ({
        id: sh.id,
        name: sh.name,
        state: sh.state,
        district: sh.district,
        lat: sh.lat,
        lng: sh.lng,
        capacity: sh.total_beds,
        total_beds: sh.total_beds,
        occupied_beds: sh.occupied_beds,
        available_beds: sh.available_beds,
        assigned_occupancy: sh.occupied_beds,
        assigned_incoming: sh.occupied_beds,
        remaining_capacity: sh.available_beds,
        utilization_pct: sh.occupancy_pct,
        capacity_shortage: 0,
        operational_status: (sh.operational_status || 'operational') as SyncShelterRecord['operational_status'],
        is_verified_override: false,
        source_category: 'synthetic_demo',
        estimation_method: 'All-India 752-district reproducible synthetic dataset',
        last_updated: sh.last_updated,
      }))
    }
    return (syncPlan?.shelters ?? []).filter((s) => {
      if (isSuperAdmin) return true
      if (scopedState && s.state.toLowerCase() !== scopedState.toLowerCase()) return false
      if (scopedDistrict && s.district.toLowerCase() !== scopedDistrict.toLowerCase()) return false
      return true
    })
  }, [useNationalMode, natItems, syncPlan?.shelters, isSuperAdmin, scopedState, scopedDistrict])

  const availableStates = useMemo(
    () =>
      isSuperAdmin
        ? useNationalMode
          ? ALL_CORRIDOR_STATES
          : Array.from(new Set((syncPlan?.shelters ?? []).map((s) => s.state))).sort()
        : [],
    [isSuperAdmin, useNationalMode, syncPlan?.shelters],
  )

  const availableDistricts = useMemo(
    () =>
      Array.from(
        new Set(
          syncedShelters
            .filter((s) => stateFilter === 'ALL' || s.state === stateFilter)
            .map((s) => s.district),
        ),
      ).sort(),
    [syncedShelters, stateFilter],
  )

  const filteredSynced = useMemo(() => {
    const q = search.trim().toLowerCase()
    return syncedShelters.filter((s) => {
      const matchState = stateFilter === 'ALL' || s.state === stateFilter
      const matchDistrict = districtFilter === 'ALL' || s.district === districtFilter
      const matchQ =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.district.toLowerCase().includes(q) ||
        s.state.toLowerCase().includes(q)
      return matchState && matchDistrict && matchQ
    })
  }, [syncedShelters, search, stateFilter, districtFilter])

  // Summary KPIs from single source of truth via getBedStatus()
  const summaryStats = useMemo(() => {
    let totalCap = 0
    let totalOcc = 0
    let totalAvail = 0
    let fullCount = 0
    let closedCount = 0
    for (const sh of syncedShelters) {
      const bed = getBedStatus({
        totalBeds: sh.total_beds ?? sh.capacity,
        occupiedBeds: sh.occupied_beds ?? sh.assigned_occupancy,
        operationalStatus: sh.operational_status,
      })
      totalCap += bed.totalBeds
      totalOcc += bed.occupiedBeds
      totalAvail += bed.availableBeds
      if (bed.status === 'FULL') fullCount += 1
      if (bed.status === 'UNAVAILABLE') closedCount += 1
    }
    if (useNationalMode && natSummary) {
      const stRow = stateFilter !== 'ALL' ? natSummary.by_state.find((s) => s.state === stateFilter) : null
      return {
        totalCap: stRow ? stRow.total_shelter_capacity : natSummary.totals.total_shelter_capacity,
        totalOcc: stRow ? stRow.occupied_beds : natSummary.totals.occupied_beds,
        totalAvail: stRow ? stRow.available_beds : natSummary.totals.available_beds,
        fullCount,
        closedCount,
      }
    }
    return { totalCap, totalOcc, totalAvail, fullCount, closedCount }
  }, [syncedShelters, useNationalMode, natSummary, stateFilter])

  const chartData = useMemo(() => {
    const slice = filteredSynced.slice(0, 12)
    const labels = makeUniqueChartLabels(slice.map((sh) => sh.name), 14)
    return slice.map((sh, i) => {
      const bed = getBedStatus({
        totalBeds: sh.total_beds ?? sh.capacity,
        occupiedBeds: sh.occupied_beds ?? sh.assigned_occupancy,
        operationalStatus: sh.operational_status,
      })
      return {
        name: labels[i],
        fullName: sh.name,
        occupied: bed.occupiedBeds,
        available: bed.availableBeds,
      }
    })
  }, [filteredSynced])

  const submitShelterOverride = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!overrideTarget || !authToken || !syncPlan) return
    setOvBusy(true)
    setOvErr(null)
    setOvMsg(null)
    try {
      const val = ovField === 'operational_status' ? ovValue : Math.max(0, Number(ovValue) || 0)
      const res = await postAdminOverride(authToken, {
        entity_type: 'shelter',
        entity_id: overrideTarget.id,
        field: ovField,
        value: val,
        reason: ovReason.trim(),
        state: overrideTarget.state,
        district: overrideTarget.district,
        scenario_id: syncPlan.scenario_id,
      })
      onSyncPlanUpdated?.(res.plan)
      setOvMsg(
        `Verified shelter update saved for ${overrideTarget.name} (${ovField}: ${res.override.previous_value} → ${res.override.updated_value}).`,
      )
      setOverrideTarget(null)
      setOvReason('')
    } catch (err) {
      setOvErr(err instanceof Error ? err.message : 'Unable to save shelter override.')
    } finally {
      setOvBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Shelter Management — ${placeLabel}`}
        description="Single-source-of-truth bed availability indicators (GREEN = Available, YELLOW = Nearing Capacity ≥75%, RED = Full / 0 Beds, GREY = Closed / Unverified)."
        badge={
          <Badge variant={summaryStats.fullCount > 0 ? 'destructive' : summaryStats.closedCount > 0 ? 'secondary' : 'success'}>
            {useNationalMode ? `ALL 36 STATES & UTs · ${formatNumber(natTotal)} shelters` : `${summaryStats.fullCount} Full · ${summaryStats.closedCount} Closed`}
          </Badge>
        }
        actions={
          isSuperAdmin ? (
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
                All 36 States &amp; UTs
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
          ) : undefined
        }
      />

      {ovMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{ovMsg}</span>
        </div>
      )}

      {/* Status Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-2 text-[11px] text-slate-300">
        <span className="font-semibold text-slate-100">Bed Status Rules:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> GREEN: Operational &amp; Beds Available
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> YELLOW: Nearing Capacity (≥75%)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> RED: Full (0 Beds Available)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> GREY: Closed / Unavailable / Unverified
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Total Capacity"
          value={formatNumber(summaryStats.totalCap)}
          sub={`Scope: ${placeLabel}`}
          icon={<Shield className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label="Occupied Beds"
          value={formatNumber(summaryStats.totalOcc)}
          sub={`${summaryStats.totalCap > 0 ? ((summaryStats.totalOcc / summaryStats.totalCap) * 100).toFixed(1) : 0}% occupancy`}
          icon={<Shield className="h-4 w-4" />}
          accent={summaryStats.fullCount > 0 ? 'red' : 'amber'}
        />
        <StatCard
          label="Available Beds"
          value={formatNumber(summaryStats.totalAvail)}
          sub="Strictly clamped ≥ 0"
          icon={<Shield className="h-4 w-4" />}
          accent={summaryStats.totalAvail === 0 && syncedShelters.length > 0 ? 'red' : 'emerald'}
        />
        <StatCard
          label="Full / Closed"
          value={`${summaryStats.fullCount} / ${summaryStats.closedCount}`}
          sub="0 beds or offline shelters"
          icon={<HeartPulse className="h-4 w-4" />}
          accent={summaryStats.fullCount > 0 ? 'red' : 'violet'}
        />
      </div>

      {/* Occupancy Chart */}
      {chartData.length > 0 && (
        <Card>
          <CardHeader className="pb-4">
            <CardTitle>Occupied vs. Available Beds — {placeLabel}</CardTitle>
            <CardDescription className="mt-1">Computed directly from total_beds − occupied_beds via single-source-of-truth status engine.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 pt-0">
            <div style={{ height: Math.max(420, chartData.length * 36 + 52) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} layout="vertical" margin={{ top: 10, right: 24, left: 10, bottom: 38 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fill: '#cbd5e1', fontSize: 11 }}
                    axisLine={{ stroke: '#334155' }}
                    tickLine={false}
                    label={{ value: 'Shelter Capacity (Beds)', position: 'insideBottom', offset: -22, fill: '#94a3b8', fontSize: 12 }}
                  />
                  <YAxis type="category" dataKey="name" width={195} tick={{ fill: '#e2e8f0', fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }}
                    labelFormatter={(_lbl, payload) => String(payload?.[0]?.payload?.fullName ?? _lbl)}
                    formatter={(val, name) => [`${formatNumber(Number(val ?? 0))} beds`, name]}
                  />
                  <Bar dataKey="occupied" stackId="b" name="Occupied Beds" fill="#f97316" barSize={18} />
                  <Bar dataKey="available" stackId="b" name="Available Beds" fill="#10b981" radius={[0, 4, 4, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="rounded-lg border border-slate-800/90 bg-slate-950/75 px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-200">
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-orange-500" /> Orange: Occupied beds (High load)</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-emerald-500" /> Green: Available beds (Open, clamped ≥ 0)</span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Recommended Shelters — {placeLabel} ({useNationalMode ? `${formatNumber(filteredSynced.length)} of ${formatNumber(natTotal)}` : filteredSynced.length})
        </span>
        <div className="flex flex-wrap items-center gap-2">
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
                {useNationalMode ? 'All 36 States & UTs' : `All States (${availableStates.length})`}
              </option>
              {availableStates.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          )}
          {useNationalMode && natTotal > 100 && stateFilter === 'ALL' && (
            <div className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-300">
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[10px]"
                disabled={natOffset === 0 || natLoading}
                onClick={() => setNatOffset((o) => Math.max(0, o - 100))}
              >
                Prev
              </Button>
              <span>
                {natOffset + 1}–{Math.min(natTotal, natOffset + 100)} / {formatNumber(natTotal)}
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[10px]"
                disabled={natOffset + 100 >= natTotal || natLoading}
                onClick={() => setNatOffset((o) => o + 100)}
              >
                Next
              </Button>
            </div>
          )}
          {availableDistricts.length > 1 && (
            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
              aria-label={`Districts in ${placeLabel}`}
            >
              <option value="ALL">All Districts in {scopedState ?? 'Scope'} ({availableDistricts.length})</option>
              {availableDistricts.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          )}
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-2.5" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search shelter or district..." className="pl-8 w-56" />
          </div>
        </div>
      </div>

      {filteredSynced.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-xs text-slate-400">
            No shelters active in {placeLabel} for the current scenario / filter.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {filteredSynced.map((sh) => {
            const bed = getBedStatus({
              totalBeds: sh.total_beds ?? sh.capacity,
              occupiedBeds: sh.occupied_beds ?? sh.assigned_occupancy,
              operationalStatus: sh.operational_status,
            })
            return (
              <Card key={sh.id} className="flex flex-col">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${bed.dotClass}`} title={bed.label} />
                        <CardTitle className="truncate text-xs">{sh.name}</CardTitle>
                      </div>
                      <CardDescription className="text-[10px] mt-0.5">
                        {sh.district}, {sh.state} · {sh.is_verified_override ? 'Admin Verified' : 'Synthetic Demo'}
                      </CardDescription>
                    </div>
                    <Badge variant={bed.badgeVariant} className="font-mono shrink-0 text-[10px]">
                      {bed.status === 'UNAVAILABLE' ? 'OFF' : `${bed.occupancyPct}%`}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5 flex-1 flex flex-col justify-between text-xs">
                  <div className="space-y-1.5">
                    <Progress value={bed.occupancyPct} indicatorClassName={bed.barClass} />
                    <div className="grid grid-cols-3 gap-1 text-[10px] text-center">
                      <div className="rounded bg-slate-950/70 p-1">
                        <div className="text-slate-500">Total</div>
                        <div className="font-mono font-bold text-slate-100">{formatNumber(bed.totalBeds)}</div>
                      </div>
                      <div className="rounded bg-slate-950/70 p-1">
                        <div className="text-slate-500">Occupied</div>
                        <div className="font-mono font-bold text-amber-300">{formatNumber(bed.occupiedBeds)}</div>
                      </div>
                      <div className="rounded bg-slate-950/70 p-1">
                        <div className="text-slate-500">Available</div>
                        <div className={`font-mono font-bold ${bed.availableBeds === 0 ? 'text-red-400' : 'text-emerald-300'}`}>
                          {formatNumber(bed.availableBeds)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400">{bed.label}</span>
                      {sh.capacity_shortage > 0 && (
                        <span className="font-mono text-red-400">Short -{formatNumber(sh.capacity_shortage)}</span>
                      )}
                    </div>
                  </div>

                  {canAdminOverride && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full h-7 text-[10px]"
                      onClick={() => {
                        setOverrideTarget(sh)
                        setOvField('verified_occupancy')
                        setOvValue(String(bed.occupiedBeds))
                        setOvReason('')
                        setOvErr(null)
                      }}
                    >
                      <ShieldCheck className="h-3 w-3" /> Admin Verify / Override
                    </Button>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Audited Admin Override Modal */}
      {overrideTarget && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs">
          <Card className="w-full max-w-md border-sky-500/45 shadow-2xl">
            <CardHeader>
              <CardTitle className="text-base">Admin Shelter Verification / Override</CardTitle>
              <CardDescription>
                {overrideTarget.name} ({overrideTarget.district}, {overrideTarget.state}). Corrections are preserved across scenario recalculations and audit-logged.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={submitShelterOverride} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Field to Update</label>
                  <select
                    value={ovField}
                    onChange={(e) => {
                      const f = e.target.value as 'capacity' | 'verified_occupancy' | 'operational_status'
                      setOvField(f)
                      if (f === 'operational_status') setOvValue(overrideTarget.operational_status)
                      else if (f === 'capacity') setOvValue(String(overrideTarget.capacity))
                      else setOvValue(String(overrideTarget.occupied_beds ?? overrideTarget.assigned_occupancy))
                    }}
                    className="w-full h-9 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                  >
                    <option value="verified_occupancy">Verified Occupied Beds</option>
                    <option value="capacity">Verified Physical Capacity</option>
                    <option value="operational_status">Operational Status (Open / Closed / Unverified)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Verified Value</label>
                  {ovField === 'operational_status' ? (
                    <select
                      value={ovValue}
                      onChange={(e) => setOvValue(e.target.value)}
                      className="w-full h-9 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                    >
                      <option value="operational">Operational</option>
                      <option value="closed">Closed</option>
                      <option value="unavailable">Unavailable</option>
                      <option value="unverified">Unverified</option>
                    </select>
                  ) : (
                    <Input
                      type="number"
                      min={0}
                      max={50000}
                      value={ovValue}
                      onChange={(e) => setOvValue(e.target.value)}
                      required
                    />
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Reason (Required for Audit Log)</label>
                  <Input
                    value={ovReason}
                    onChange={(e) => setOvReason(e.target.value)}
                    placeholder="e.g., Verified headcount from shelter warden"
                    required
                    minLength={3}
                  />
                </div>
                {ovErr && (
                  <div className="rounded border border-red-500/45 bg-red-950/35 px-2.5 py-1.5 text-red-200">
                    {ovErr}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <Button type="button" variant="outline" size="sm" onClick={() => setOverrideTarget(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={ovBusy || !authToken}>
                    {ovBusy ? 'Saving...' : 'Save & Recalculate'}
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
