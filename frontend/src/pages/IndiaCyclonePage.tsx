import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Compass,
  Info,
  MapPin,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Users,
  Wind,
} from 'lucide-react'
import { IndiaCycloneMap } from '@/components/IndiaCycloneMap'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader, StatCard } from '@/components/ui/stat-card'
import type { AuthUser, NationalMapOverviewPayload } from '@/lib/auth'
import { ALL_CORRIDOR_STATES } from '@/lib/placeCorridors'
import type { RoadRouteOption } from '@/lib/routing'
import type {
  CycloneRiskLevel,
  CycloneScenarioMeta,
  CycloneStatusPayload,
  SynchronizedPlanPayload,
} from '@/lib/types'
import { formatNumber } from '@/lib/utils'

const STATE_TO_SCENARIO_ID: Record<string, string> = {
  Gujarat: 'gujarat_replay',
  Maharashtra: 'maharashtra_mumbai',
  Goa: 'goa_coastal',
  Karnataka: 'karavali_demo',
  Kerala: 'kerala_coastal',
  'Tamil Nadu': 'tamil_nadu',
  'Andhra Pradesh': 'andhra_pradesh',
  Telangana: 'telangana_inland',
  Odisha: 'odisha_coastal',
  'West Bengal': 'west_bengal_delta',
}

const STATE_SCENARIO_BUTTONS: { label: string; scenarioId: string }[] = [
  ...ALL_CORRIDOR_STATES.map((st) => ({
    label: st,
    scenarioId: STATE_TO_SCENARIO_ID[st] ?? '',
  })),
  { label: 'Multi-State (East Coast)', scenarioId: 'multi_state_east_coast' },
  { label: 'Calm Baseline', scenarioId: 'calm_arabian_bob' },
]

interface IndiaCyclonePageProps {
  status: CycloneStatusPayload | null
  syncPlan: SynchronizedPlanPayload | null
  scenarios: CycloneScenarioMeta[]
  stateBoundaries: GeoJSON.FeatureCollection | null
  districtBoundaries: GeoJSON.FeatureCollection | null
  selectedScenarioId: string
  compareScenarioId: string
  activeHourOffset: number | null
  autoPollEnabled: boolean
  loading: boolean
  error: string | null
  authUser?: AuthUser | null
  nationalMapData?: NationalMapOverviewPayload | null
  roadRoutesMap?: Record<string, RoadRouteOption[]>
  selectedIndiaRouteKey?: string | null
  onSelectIndiaRouteKey?: (key: string | null) => void
  onSelectScenario: (id: string) => void
  onSelectCompare: (id: string) => void
  onHourOffsetChange: (hour: number) => void
  onToggleAutoPoll: () => void
  onRefresh: () => void
  onApplyRecommendedDemand: (multiplier: number) => void
}

const RISK_BADGE: Record<CycloneRiskLevel, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  LOW: 'success',
  MODERATE: 'warning',
  HIGH: 'warning',
  'VERY HIGH': 'destructive',
}

export function IndiaCyclonePage({
  status,
  syncPlan,
  scenarios,
  stateBoundaries,
  districtBoundaries,
  selectedScenarioId,
  compareScenarioId,
  activeHourOffset,
  autoPollEnabled,
  loading,
  error,
  authUser = null,
  nationalMapData = null,
  roadRoutesMap = {},
  selectedIndiaRouteKey = null,
  onSelectIndiaRouteKey,
  onSelectScenario,
  onSelectCompare,
  onHourOffsetChange,
  onToggleAutoPoll,
  onRefresh,
  onApplyRecommendedDemand,
}: IndiaCyclonePageProps) {
  const [playing, setPlaying] = useState(false)
  const [showImdDocs, setShowImdDocs] = useState(false)
  const isSuperAdmin = !authUser || authUser.role === 'SUPER_ADMIN'
  const scopedState = isSuperAdmin ? null : (authUser?.state ?? null)
  const scopedDistrict = isSuperAdmin ? null : (authUser?.district ?? null)
  const [stateFilter, setStateFilter] = useState<string>(scopedState ?? 'ALL')
  const [districtFilter, setDistrictFilter] = useState<string>(scopedDistrict ?? 'ALL')
  const effectiveStateFilter = scopedState ?? stateFilter
  const effectiveDistrictFilter = scopedDistrict ?? districtFilter
  const visibleScenarioButtons = isSuperAdmin
    ? STATE_SCENARIO_BUTTONS
    : STATE_SCENARIO_BUTTONS.filter(
        (b) => b.label.toLowerCase() === (scopedState ?? '').toLowerCase() || b.scenarioId === 'calm_arabian_bob',
      )
  const defaultScenarioId = authUser?.default_scenario ?? null
  const visibleScenarios = useMemo(() => {
    if (isSuperAdmin) return scenarios
    const allowedIds = new Set(visibleScenarioButtons.map((b) => b.scenarioId))
    if (defaultScenarioId) allowedIds.add(defaultScenarioId)
    return scenarios.filter((sc) => allowedIds.has(sc.id))
  }, [isSuperAdmin, scenarios, visibleScenarioButtons, defaultScenarioId])

  // All districts inside the authorized state (strictly from backend-filtered status.districts)
  const stateDistrictsList = useMemo(() => {
    if (isSuperAdmin) return []
    const rows = (status?.districts ?? []).filter(
      (d) =>
        (!scopedState || d.state.toLowerCase() === scopedState.toLowerCase()) &&
        (!scopedDistrict || d.district.toLowerCase() === scopedDistrict.toLowerCase()),
    )
    return [...rows].sort((a, b) => b.exposure_score - a.exposure_score || a.district.localeCompare(b.district))
  }, [isSuperAdmin, status?.districts, scopedState, scopedDistrict])

  const activeDistrictObj = useMemo(
    () =>
      effectiveDistrictFilter !== 'ALL'
        ? stateDistrictsList.find((d) => d.district.toLowerCase() === effectiveDistrictFilter.toLowerCase()) ?? null
        : null,
    [stateDistrictsList, effectiveDistrictFilter],
  )

  const activeDistrictSyncStats = useMemo(() => {
    if (!activeDistrictObj || !syncPlan) return null
    const dLow = activeDistrictObj.district.toLowerCase()
    const villages = syncPlan.villages.filter((v) => v.district.toLowerCase() === dLow)
    const shelters = syncPlan.shelters.filter((s) => s.district.toLowerCase() === dLow)
    return {
      villages: villages.length,
      shelters: shelters.length,
      evacuees: villages.reduce((s, v) => s + v.estimated_evac_requirement, 0),
    }
  }, [activeDistrictObj, syncPlan])

  const timeline = useMemo(() => status?.timeline ?? [], [status?.timeline])
  const currentIdx = Math.max(
    0,
    timeline.findIndex(
      (pt) => pt.hour_offset === (activeHourOffset ?? status?.current_position.hour_offset ?? 0),
    ),
  )

  // Automated timeline playback
  useEffect(() => {
    if (!playing || timeline.length < 2) return
    const timer = window.setInterval(() => {
      const nextIdx = (currentIdx + 1) % timeline.length
      onHourOffsetChange(timeline[nextIdx].hour_offset)
    }, 1500)
    return () => window.clearInterval(timer)
  }, [playing, currentIdx, timeline, onHourOffsetChange])

  // When a specific district is picked in a state authority view, show that district even if LOW/MODERATE;
  // otherwise show all high-risk districts in the authorized scope (or all state districts if none are HIGH/VERY HIGH).
  const filteredDistricts = useMemo(() => {
    if (!isSuperAdmin && effectiveDistrictFilter !== 'ALL') {
      return stateDistrictsList.filter(
        (d) => d.district.toLowerCase() === effectiveDistrictFilter.toLowerCase(),
      )
    }
    const highRisk = (status?.top_high_risk_districts ?? []).filter(
      (d) =>
        (effectiveStateFilter === 'ALL' || d.state.toLowerCase() === effectiveStateFilter.toLowerCase()) &&
        (!scopedDistrict || d.district.toLowerCase() === scopedDistrict.toLowerCase()),
    )
    if (!isSuperAdmin && highRisk.length === 0) {
      return stateDistrictsList
    }
    return highRisk
  }, [isSuperAdmin, effectiveDistrictFilter, stateDistrictsList, status?.top_high_risk_districts, effectiveStateFilter, scopedDistrict])

  return (
    <div className="space-y-4">
      <PageHeader
        title="India Cyclone Tracking & Dynamic Risk"
        description="Automatic 28-state, 8-UT & 752-district cyclone exposure assessment powered by IMD API integration with labelled Demonstration Mode fallback."
        badge={
          status?.is_demo_mode ? (
            <Badge variant="warning">DEMONSTRATION MODE</Badge>
          ) : (
            <Badge variant="success">LIVE IMD API</Badge>
          )
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setShowImdDocs((v) => !v)}>
              <Info className="h-3.5 w-3.5" /> IMD API Setup
            </Button>
            <Button variant={autoPollEnabled ? 'default' : 'outline'} size="sm" onClick={onToggleAutoPoll}>
              Auto-Poll: {autoPollEnabled ? 'ON' : 'OFF'}
            </Button>
            <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
          </>
        }
      />

      {/* Transparent Data-Source Status Banner */}
      {status && (
        <div
          className={`flex flex-col gap-1.5 rounded-xl border p-3.5 text-xs ${
            status.is_demo_mode
              ? 'border-amber-500/40 bg-amber-950/25 text-amber-200'
              : 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {status.is_demo_mode
                ? 'DEMONSTRATION MODE — Live IMD credentials not configured; showing synthetic/historical-replay data.'
                : 'Connected to Official IMD API (api.imd.gov.in).'}
            </div>
            <span className="font-mono text-[10px] opacity-85">
              Last update: {new Date(status.last_updated).toLocaleTimeString()} · Poll interval: {status.poll_interval_seconds}s
            </span>
          </div>
          {status.live_fallback_reason && (
            <div className="text-[11px] opacity-90">
              Fallback reason: {status.live_fallback_reason}
            </div>
          )}
        </div>
      )}

      {showImdDocs && status && (
        <Card className="border-sky-500/35">
          <CardHeader className="pb-2">
            <CardTitle>Official IMD API Integration &amp; Access Requirements</CardTitle>
            <CardDescription>
              Verified against <code>{status.imd_status.base_url}</code> — all four endpoints return <code>401 Unauthorized</code> without registration, API key/JWT, and static IP whitelisting.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-200">Configured Backend Endpoints</div>
              {Object.entries(status.imd_status.endpoints).map(([key, path]) => (
                <div key={key} className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-2.5 py-1 font-mono text-[11px]">
                  <span className="text-sky-300">{path}</span>
                  <Badge variant={status.imd_status.credentials_configured ? 'success' : 'warning'} className="text-[9px]">
                    {status.imd_status.credentials_configured ? 'Creds Set' : '401 / Needs Key'}
                  </Badge>
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-200">Setup Steps (Backend-Only)</div>
              <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300">
                {status.imd_status.setup_requirements.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          </CardContent>
        </Card>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* All 28 States & 8 UTs Selector (ADMIN) / Authorized State + Districts (Authority) */}
      <Card className="border-sky-500/30">
        <CardContent className="p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-200 uppercase tracking-wider">
              {isSuperAdmin
                ? 'Select Demo Cyclone Scenario — All 28 States & 8 UTs'
                : `${scopedState} — Authorized Evacuation Scenario`}
            </span>
            {syncPlan && (
              <span className="font-mono text-sky-300">
                Progress: {syncPlan.summary.evacuation_progress_pct ?? 0}% · {formatNumber(syncPlan.summary.assigned_evacuees)}/{formatNumber(syncPlan.summary.estimated_evacuees)} assigned · {formatNumber(syncPlan.summary.unassigned_evacuees)} unallocated
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  setPlaying(false)
                  setStateFilter('ALL')
                }}
                className={`cursor-pointer rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  stateFilter === 'ALL'
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600 hover:text-white'
                }`}
              >
                All 36 States &amp; UTs
              </button>
            )}
            {visibleScenarioButtons.map((btn) => {
              const isPreset = btn.scenarioId === 'multi_state_east_coast' || btn.scenarioId === 'calm_arabian_bob'
              const hasTrack = Boolean(btn.scenarioId) && !isPreset
              const active = isSuperAdmin
                ? isPreset
                  ? selectedScenarioId === btn.scenarioId && stateFilter === 'ALL'
                  : stateFilter === btn.label
                : selectedScenarioId === btn.scenarioId
              return (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => {
                    setPlaying(false)
                    if (isSuperAdmin) {
                      if (isPreset) {
                        setStateFilter('ALL')
                        onSelectScenario(btn.scenarioId)
                      } else {
                        setStateFilter(btn.label)
                        if (btn.scenarioId) onSelectScenario(btn.scenarioId)
                      }
                    } else if (btn.scenarioId) {
                      onSelectScenario(btn.scenarioId)
                    }
                  }}
                  title={
                    hasTrack
                      ? `${btn.label} — dedicated cyclone replay scenario`
                      : isPreset
                        ? btn.label
                        : `${btn.label} — focus state districts & live exposure`
                  }
                  className={`cursor-pointer inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? isPreset && btn.scenarioId === 'multi_state_east_coast'
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600 hover:text-white'
                  }`}
                >
                  {hasTrack && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
                  {btn.label}
                </button>
              )
            })}
          </div>
          {isSuperAdmin && (
            <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Dedicated cyclone replay scenario (10 states)
              </span>
              <span>Other 26 states &amp; UTs focus district polygons &amp; current track exposure cleanly (zero fake risk).</span>
            </div>
          )}

          {/* Authorized State Districts Selector (strictly ONLY this state's districts) */}
          {!isSuperAdmin && stateDistrictsList.length > 0 && (
            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                <span className="font-semibold uppercase tracking-wider text-slate-400">
                  {scopedDistrict
                    ? `Assigned District (${scopedState})`
                    : `Districts in ${scopedState} (${stateDistrictsList.length})`}
                </span>
                <div className="flex flex-wrap items-center gap-2 text-slate-400">
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" /> Very High</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-orange-500" /> High</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-yellow-400" /> Moderate</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Low</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                {!scopedDistrict && (
                  <button
                    type="button"
                    onClick={() => setDistrictFilter('ALL')}
                    className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      effectiveDistrictFilter === 'ALL'
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                        : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    All {stateDistrictsList.length} Districts
                  </button>
                )}
                {stateDistrictsList.map((d) => {
                  const active = effectiveDistrictFilter.toLowerCase() === d.district.toLowerCase()
                  const dotColor =
                    d.risk_level === 'VERY HIGH'
                      ? 'bg-red-500'
                      : d.risk_level === 'HIGH'
                        ? 'bg-orange-500'
                        : d.risk_level === 'MODERATE'
                          ? 'bg-yellow-400'
                          : 'bg-emerald-500'
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => !scopedDistrict && setDistrictFilter(active ? 'ALL' : d.district)}
                      className={`cursor-pointer inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                          : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600 hover:text-white'
                      }`}
                      title={`${d.district} (${d.state}) — ${d.risk_level} (${d.exposure_score}) · Track ${d.distance_to_track_km} km · Wind ${d.estimated_wind_kmh} km/h`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                      <span>{d.district}</span>
                      <span className="font-mono text-[10px] text-slate-400">{d.exposure_score}</span>
                    </button>
                  )
                })}
              </div>
              {activeDistrictObj && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/35 bg-sky-950/25 px-3 py-1.5 text-[11px]">
                  <span className="font-semibold text-white">
                    {activeDistrictObj.district}, {activeDistrictObj.state}{' '}
                    <Badge variant={RISK_BADGE[activeDistrictObj.risk_level]} className="ml-1 text-[9px]">
                      {activeDistrictObj.risk_level} ({activeDistrictObj.exposure_score})
                    </Badge>
                  </span>
                  <span className="font-mono text-[10px] text-sky-200">
                    Track {activeDistrictObj.distance_to_track_km} km · Wind {activeDistrictObj.estimated_wind_kmh} km/h · Rain {activeDistrictObj.estimated_rainfall_mm} mm
                    {activeDistrictSyncStats && (
                      <>
                        {' '}· {activeDistrictSyncStats.villages} villages · {activeDistrictSyncStats.shelters} shelters · {formatNumber(activeDistrictSyncStats.evacuees)} est. evacuees
                      </>
                    )}
                  </span>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Scenario Simulator & Timeline Playback Controls */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 items-end">
            <div className="space-y-1">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Cyclone Scenario (Replay / Synthetic)
              </label>
              <select
                value={
                  !isSuperAdmin && !scopedDistrict && districtFilter !== 'ALL'
                    ? `district::${districtFilter}`
                    : selectedScenarioId
                }
                onChange={(e) => {
                  const val = e.target.value
                  setPlaying(false)
                  if (val.startsWith('district::')) {
                    const distName = val.slice('district::'.length)
                    setDistrictFilter(distName)
                  } else {
                    if (!scopedDistrict) setDistrictFilter('ALL')
                    onSelectScenario(val)
                  }
                }}
                className="w-full h-9 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
              >
                {!isSuperAdmin && stateDistrictsList.length > 0 ? (
                  <>
                    <optgroup label="Cyclone Track Scenarios">
                      {visibleScenarios.map((sc) => (
                        <option key={sc.id} value={sc.id}>
                          {sc.name} ({sc.basin})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={`Districts in ${scopedState} (${stateDistrictsList.length})`}>
                      {stateDistrictsList.map((d) => (
                        <option key={d.id} value={`district::${d.district}`}>
                          {d.district} — {d.risk_level} ({d.exposure_score}) · {d.estimated_wind_kmh} km/h
                        </option>
                      ))}
                    </optgroup>
                  </>
                ) : (
                  visibleScenarios.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name} ({sc.basin})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Compare Against Previous / Alt Track
              </label>
              <select
                value={compareScenarioId}
                onChange={(e) => onSelectCompare(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
              >
                <option value="">None</option>
                {visibleScenarios
                  .filter((sc) => sc.id !== selectedScenarioId)
                  .map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant={playing ? 'destructive' : 'default'}
                size="sm"
                className="flex-1"
                onClick={() => setPlaying((p) => !p)}
                disabled={timeline.length < 2}
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? 'Pause Movement' : 'Play Cyclone Movement'}
              </Button>
            </div>
          </div>

          {/* Forecast Timeline Slider */}
          {timeline.length >= 2 && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Forecast Timeline:{' '}
                  <strong className="text-sky-300 font-mono">
                    {timeline[currentIdx]?.label}
                  </strong>{' '}
                  <span className="text-[11px] text-slate-400">
                    ({timeline[currentIdx]?.phase === 'observed' ? 'Observed' : 'Projected'})
                  </span>
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {timeline[currentIdx]?.lat.toFixed(2)}°N, {timeline[currentIdx]?.lng.toFixed(2)}°E ·{' '}
                  {timeline[currentIdx]?.wind_kmh} km/h
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={timeline.length - 1}
                step={1}
                value={currentIdx}
                onChange={(e) => {
                  setPlaying(false)
                  const pt = timeline[Number(e.target.value)]
                  if (pt) onHourOffsetChange(pt.hour_offset)
                }}
                className="w-full accent-sky-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                {timeline.map((pt, i) => (
                  <span key={`${pt.hour_offset}-${i}`} className={i === currentIdx ? 'text-sky-300 font-bold' : ''}>
                    {pt.label.split(' ')[0]}
                  </span>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Core Cyclone Tracking KPIs */}
      {status && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard
            label="Active Cyclone"
            value={status.cyclone_name.split(' (')[0]}
            sub={status.current_position.category || status.scenario_kind}
            icon={<Wind className="h-4 w-4" />}
            accent="amber"
          />
          <StatCard
            label="Location & Wind"
            value={`${status.current_position.wind_kmh} km/h`}
            sub={`${status.current_position.lat.toFixed(2)}°N, ${status.current_position.lng.toFixed(2)}°E`}
            icon={<MapPin className="h-4 w-4" />}
            accent="red"
          />
          <StatCard
            label="Movement Vector"
            value={status.movement.direction_compass}
            sub={`${status.movement.speed_kmh} km/h (${status.movement.direction_deg}°)`}
            icon={<Compass className="h-4 w-4" />}
            accent="cyan"
          />
          <StatCard
            label="Exposed States"
            value={`${status.risk_summary.exposed_states} / ${status.risk_summary.total_states}`}
            sub={`${status.risk_summary.high_risk_states} High / Very High`}
            icon={<ShieldAlert className="h-4 w-4" />}
            accent={status.risk_summary.high_risk_states > 0 ? 'red' : 'emerald'}
          />
          <div className="col-span-2 lg:col-span-1">
            <StatCard
              label="High-Risk Districts"
              value={status.risk_summary.very_high_districts + status.risk_summary.high_districts}
              sub={`${status.risk_summary.very_high_districts} Very High · ${status.risk_summary.moderate_districts} Mod`}
              icon={<Users className="h-4 w-4" />}
              accent={status.risk_summary.very_high_districts > 0 ? 'red' : 'amber'}
            />
          </div>
        </div>
      )}

      {/* Main Map + Right Side Summary */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-stretch">
        <div className="xl:col-span-8 flex flex-col min-h-[540px]">
          {status ? (
            <IndiaCycloneMap
              status={status}
              syncPlan={syncPlan}
              stateBoundaries={stateBoundaries}
              districtBoundaries={districtBoundaries}
              minHeight="100%"
              evacuationMode
              focusState={effectiveStateFilter}
              roadRoutesMap={roadRoutesMap}
              selectedRouteKey={selectedIndiaRouteKey}
              onSelectRouteKey={onSelectIndiaRouteKey}
              nationalMapData={isSuperAdmin ? nationalMapData : null}
            />
          ) : (
            <Card className="flex-1 min-h-[540px] flex items-center justify-center text-xs text-slate-400">
              Loading India cyclone tracker (28 States &amp; 8 UTs)...
            </Card>
          )}
        </div>

        <div className="xl:col-span-4 space-y-3">
          {/* Projected Landfall & State-Aware Live Evacuation Bridge (NEVER static Karnataka data) */}
          {status && (() => {
            const liveVillages = (syncPlan?.villages ?? []).filter(
              (v) => !scopedState || v.state.toLowerCase() === scopedState.toLowerCase(),
            )
            const liveShelters = (syncPlan?.shelters ?? []).filter(
              (s) => !scopedState || s.state.toLowerCase() === scopedState.toLowerCase(),
            )
            const liveRelief = (syncPlan?.relief.per_shelter ?? []).filter(
              (r) => !scopedState || r.state.toLowerCase() === scopedState.toLowerCase(),
            )
            const critVillage = [...liveVillages].sort((a, b) => a.distance_to_track_km - b.distance_to_track_km)[0]
            const shortageShelter = liveShelters.find((s) => s.capacity_shortage > 0)
            const topFoodShort = [...liveRelief].sort((a, b) => b.food_shortage - a.food_shortage)[0]
            const dynamicRecs: string[] = []
            if (critVillage) {
              dynamicRecs.push(
                `Prioritize ${critVillage.name} (${critVillage.district}) — ${critVillage.distance_to_track_km} km from track, est. ${formatNumber(critVillage.estimated_evac_requirement)} evacuees.`,
              )
            }
            if (shortageShelter) {
              dynamicRecs.push(
                `Add +${formatNumber(shortageShelter.capacity_shortage)} beds near ${shortageShelter.district} (${shortageShelter.name} at capacity).`,
              )
            }
            if (topFoodShort && topFoodShort.food_shortage > 0) {
              dynamicRecs.push(
                `Dispatch +${formatNumber(topFoodShort.food_shortage)} meals to ${topFoodShort.shelter_name} (${topFoodShort.district}).`,
              )
            }
            if (dynamicRecs.length === 0) {
              dynamicRecs.push(
                `No urgent shortages detected across ${scopedState ?? 'monitored states'} under the active cyclone scenario.`,
              )
            }
            const mult =
              status.risk_summary.very_high_districts > 0
                ? 1.25
                : status.risk_summary.high_districts > 0
                  ? 1.15
                  : 1.0
            return (
              <Card className="border-sky-500/30">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Projected Landfall &amp; Evacuation Link — {scopedState ?? 'All 28 States & 8 UTs'}</CardTitle>
                  <CardDescription>
                    {status.landfall
                      ? `${status.landfall.region} (~${status.landfall.eta_label})`
                      : 'No landfall projected inside forecast window.'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2 text-center">
                      <div className="font-mono text-lg font-bold text-white">
                        {liveVillages.length}
                      </div>
                      <div className="text-[10px] text-slate-400">Tracked Settlements</div>
                    </div>
                    <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2 text-center">
                      <div className="font-mono text-lg font-bold text-sky-300">
                        {liveShelters.length}
                      </div>
                      <div className="text-[10px] text-slate-400">Operational Shelters</div>
                    </div>
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-300">
                    {dynamicRecs.map((rec, i) => (
                      <li key={i}>• {rec}</li>
                    ))}
                  </ul>
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={() => onApplyRecommendedDemand(mult)}
                  >
                    Review in Evacuation Optimizer ({mult}×)
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </CardContent>
              </Card>
            )
          })()}

          {/* Warnings & Bulletins */}
          {status && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Active Bulletins &amp; Warnings</CardTitle>
                <CardDescription>
                  Clearly separates official IMD warnings from demo exposure advisories.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 max-h-[290px] overflow-y-auto pr-1">
                {status.warnings.map((w) => (
                  <div
                    key={w.id}
                    className={`rounded-lg border p-2.5 text-xs ${
                      w.severity === 'critical'
                        ? 'border-red-500/40 bg-red-950/25'
                        : w.severity === 'warning'
                          ? 'border-amber-500/35 bg-amber-950/20'
                          : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-100">{w.title}</span>
                      <Badge variant={w.is_official ? 'success' : 'secondary'} className="text-[9px] shrink-0">
                        {w.is_official ? 'Official IMD' : 'Demo Score'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300">{w.detail}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* State-Level Risk Table (All 10 States) + High-Risk Districts */}
      {status && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <Card className="xl:col-span-7">
            <CardHeader className="pb-2">
              <CardTitle>
                {isSuperAdmin
                  ? 'State-Level Risk Aggregation (28 States & 8 UTs)'
                  : `State-Level Risk Summary — ${scopedState} (All States Overview)`}
              </CardTitle>
              <CardDescription>
                {isSuperAdmin
                  ? 'Aggregated strictly from district-level exposure scores; official warnings only shown when verified from IMD.'
                  : `Read-only meteorological exposure across all states & UTs. Districts, villages, shelters, relief, and routes remain strictly scoped to ${scopedState}.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 border-y border-slate-800 bg-slate-950/95 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-2">State</th>
                    <th className="px-3 py-2">Calculated Exposure</th>
                    <th className="px-3 py-2">Official IMD</th>
                    <th className="px-3 py-2 text-right">High / VH Dist.</th>
                    <th className="px-3 py-2 text-right">Nearest Track</th>
                    <th className="px-4 py-2 text-right">Peak Wind</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {((status as { all_states_summary?: typeof status.states }).all_states_summary ?? status.states).map((st) => {
                      const isMyState = !scopedState || st.state.toLowerCase() === scopedState.toLowerCase()
                      return (
                    <tr
                      key={st.state}
                      onClick={() => isSuperAdmin && setStateFilter((cur) => (cur === st.state ? 'ALL' : st.state))}
                      className={`transition-colors ${
                        isSuperAdmin ? 'cursor-pointer hover:bg-slate-800/40' : ''
                      } ${
                        isMyState && scopedState
                          ? 'bg-sky-950/40'
                          : effectiveStateFilter === st.state
                            ? 'bg-sky-950/35'
                            : !isMyState
                              ? 'opacity-80'
                              : ''
                      }`}
                    >
                      <td className="px-4 py-2 font-semibold text-slate-100">
                        {st.state}
                        <span className="ml-1.5 text-[10px] text-slate-500 font-normal">
                          ({(st as { state_id?: string }).state_id ? `${(st as { state_id?: string }).state_id} · ` : ''}{st.district_count})
                        </span>
                        {scopedState && isMyState && (
                          <Badge variant="default" className="ml-1.5 text-[8px]">Your State</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant={RISK_BADGE[st.risk_level]}>
                          {st.risk_level} · {st.max_district_score}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-[10px] text-slate-400">
                        {st.official_warning_level ? (
                          <Badge variant="default">{st.official_warning_level}</Badge>
                        ) : (
                          'None loaded'
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-200">
                        {st.high_or_very_high_districts}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-300">
                        {formatNumber(Math.round(st.nearest_track_km))} km
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-amber-300">
                        {st.max_estimated_wind_kmh} km/h
                      </td>
                    </tr>
                    )
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card className="xl:col-span-5">
            <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>
                  {!isSuperAdmin && effectiveDistrictFilter !== 'ALL'
                    ? `District Exposure — ${effectiveDistrictFilter}`
                    : 'Districts Risk Breakdown'}
                </CardTitle>
                <CardDescription>
                  {effectiveStateFilter === 'ALL'
                    ? 'Top exposed districts across monitored states.'
                    : scopedDistrict
                      ? `Scoped: ${scopedDistrict}, ${scopedState}`
                      : effectiveDistrictFilter !== 'ALL'
                        ? `Filtered to ${effectiveDistrictFilter}, ${scopedState}`
                        : `Showing districts in ${effectiveStateFilter} only.`}
                </CardDescription>
              </div>
              {isSuperAdmin && stateFilter !== 'ALL' && (
                <Button variant="ghost" size="sm" onClick={() => setStateFilter('ALL')}>
                  Show All
                </Button>
              )}
              {!isSuperAdmin && !scopedDistrict && districtFilter !== 'ALL' && (
                <Button variant="ghost" size="sm" onClick={() => setDistrictFilter('ALL')}>
                  All {stateDistrictsList.length}
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
              {filteredDistricts.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  No HIGH or VERY HIGH risk districts under this scenario/filter.
                </p>
              ) : (
                filteredDistricts.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-100 truncate">
                        {d.district}
                        <span className="ml-1.5 text-[10px] font-normal text-slate-400">{d.state}</span>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Track {d.distance_to_track_km} km · Wind {d.estimated_wind_kmh} km/h · Rain {d.estimated_rainfall_mm} mm
                        {d.in_uncertainty_cone && <span className="ml-1 text-purple-300 font-semibold">· In Cone</span>}
                      </div>
                    </div>
                    <Badge variant={RISK_BADGE[d.risk_level]} className="shrink-0 font-mono">
                      {d.risk_level} ({d.exposure_score})
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
