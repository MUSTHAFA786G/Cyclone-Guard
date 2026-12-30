import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Droplets,
  HeartPulse,
  RefreshCw,
  RotateCcw,
  Utensils,
} from 'lucide-react'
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
import { PageHeader } from '@/components/ui/stat-card'
import {
  fetchNationalCollectionApi,
  fetchScopedDistrictsApi,
  type AuthUser,
  type NationalShelterItem,
  type ScopedDistrictItem,
} from '@/lib/auth'
import { ALL_CORRIDOR_STATES } from '@/lib/placeCorridors'
import type { ReliefReport, SynchronizedPlanPayload } from '@/lib/types'
import { csvCell, downloadBlobFile, formatNumber, makeUniqueChartLabels } from '@/lib/utils'

interface ReliefPanelProps {
  relief: ReliefReport
  syncPlan: SynchronizedPlanPayload | null
  authToken?: string | null
  authUser?: AuthUser | null
  durationDays: number
  bufferPct: number
  onDurationChange: (days: number) => void
  onBufferChange: (pct: number) => void
}

const DEFAULT_RATES = {
  waterPerPersonPerDay: 3.0,
  foodPerPersonPerDay: 3.0,
  medKitsPerPerson: 0.15,
}

export function ReliefPanel({
  syncPlan,
  authToken = null,
  authUser = null,
  durationDays,
  bufferPct,
  onDurationChange,
  onBufferChange,
}: ReliefPanelProps) {
  const isSuperAdmin = !authUser || authUser.role === 'SUPER_ADMIN'
  const scopedState = isSuperAdmin ? null : (authUser?.state ?? null)
  const scopedDistrict = isSuperAdmin ? null : (authUser?.district ?? null)

  const [datasetMode, setDatasetMode] = useState<'national' | 'active'>('national')
  const [stateFilter, setStateFilter] = useState<string>('ALL')
  const [districtFilter, setDistrictFilter] = useState<string>('ALL')
  const [natOffset, setNatOffset] = useState(0)
  const [natTotal, setNatTotal] = useState(0)
  const [natShelters, setNatShelters] = useState<NationalShelterItem[]>([])
  const [natLoading, setNatLoading] = useState(false)
  const [districtCatalog, setDistrictCatalog] = useState<ScopedDistrictItem[]>([])

  const useAllDistrictsMode = Boolean(authToken && datasetMode === 'national')

  useEffect(() => {
    if (!authToken) return
    let active = true
    const stParam = isSuperAdmin && stateFilter !== 'ALL' ? stateFilter : undefined
    void fetchScopedDistrictsApi(authToken, stParam)
      .then((res) => {
        if (active) setDistrictCatalog(res.districts)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [authToken, isSuperAdmin, stateFilter])

  useEffect(() => {
    if (!useAllDistrictsMode || !authToken) return
    let active = true
    const effState = isSuperAdmin ? (stateFilter !== 'ALL' ? stateFilter : undefined) : (scopedState ?? undefined)
    const effDist = scopedDistrict ?? (districtFilter !== 'ALL' ? districtFilter : undefined)
    const pageSize = effState ? 250 : 100
    const t = window.setTimeout(() => {
      setNatLoading(true)
      void fetchNationalCollectionApi<NationalShelterItem>(authToken, 'shelters', {
        state: effState,
        district: effDist,
        limit: pageSize,
        offset: natOffset,
      })
        .then((res) => {
          if (!active) return
          setNatShelters(res.items)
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
  }, [useAllDistrictsMode, authToken, isSuperAdmin, scopedState, scopedDistrict, stateFilter, districtFilter, natOffset])

  const placeLabel = scopedDistrict
    ? `${scopedDistrict}, ${scopedState}`
    : scopedState
      ? scopedState
      : useAllDistrictsMode
        ? stateFilter !== 'ALL'
          ? stateFilter
          : 'All 28 States & 8 UTs'
        : 'Active Cyclone States'

  // Relief rows strictly scoped to authority jurisdiction (or all 36 States & UTs for ADMIN)
  const scopedRows = useMemo(() => {
    if (useAllDistrictsMode) {
      return natShelters.map((sh) => {
        const medReq = Math.ceil(sh.occupied_beds * 0.15)
        const foodShort = Math.max(0, sh.food_required_meals - sh.food_stock_meals)
        const waterShort = Math.max(0, sh.water_required_liters - sh.water_stock_liters)
        const medShort = Math.max(0, medReq - sh.medical_kits)
        return {
          shelter_id: sh.id,
          shelter_name: sh.name,
          state: sh.state,
          district: sh.district,
          assigned_evacuees: sh.occupied_beds,
          food_required: sh.food_required_meals,
          food_available: sh.food_stock_meals,
          food_shortage: foodShort,
          food_surplus: Math.max(0, sh.food_stock_meals - sh.food_required_meals),
          water_required: sh.water_required_liters,
          water_available: sh.water_stock_liters,
          water_shortage: waterShort,
          water_surplus: Math.max(0, sh.water_stock_liters - sh.water_required_liters),
          medical_required: medReq,
          medical_available: sh.medical_kits,
          medical_shortage: medShort,
          medical_surplus: Math.max(0, sh.medical_kits - medReq),
          blankets_required: sh.occupied_beds,
          essentials_required: Math.ceil(sh.occupied_beds * 0.5),
        }
      })
    }
    return (syncPlan?.relief.per_shelter ?? []).filter((r) => {
      if (isSuperAdmin) return true
      if (scopedState && r.state.toLowerCase() !== scopedState.toLowerCase()) return false
      if (scopedDistrict && r.district.toLowerCase() !== scopedDistrict.toLowerCase()) return false
      return true
    })
  }, [useAllDistrictsMode, natShelters, syncPlan?.relief.per_shelter, isSuperAdmin, scopedState, scopedDistrict])

  const availableDistricts = useMemo(
    () => Array.from(new Set(districtCatalog.map((d) => d.district))).sort(),
    [districtCatalog],
  )

  const scopedTotals = useMemo(() => {
    const t = {
      evacuees: 0,
      foodReq: 0,
      foodAvail: 0,
      foodShort: 0,
      foodSurplus: 0,
      waterReq: 0,
      waterAvail: 0,
      waterShort: 0,
      waterSurplus: 0,
      medReq: 0,
      medAvail: 0,
      medShort: 0,
      medSurplus: 0,
      blanketsReq: 0,
      essentialsReq: 0,
    }
    for (const r of scopedRows) {
      t.evacuees += r.assigned_evacuees
      t.foodReq += r.food_required
      t.foodAvail += r.food_available ?? 0
      t.foodShort += r.food_shortage
      t.foodSurplus += r.food_surplus
      t.waterReq += r.water_required
      t.waterAvail += r.water_available ?? 0
      t.waterShort += r.water_shortage
      t.waterSurplus += r.water_surplus
      t.medReq += r.medical_required
      t.medAvail += r.medical_available ?? 0
      t.medShort += r.medical_shortage
      t.medSurplus += r.medical_surplus
      t.blanketsReq += (r as { blankets_required?: number }).blankets_required ?? r.assigned_evacuees
      t.essentialsReq += (r as { essentials_required?: number }).essentials_required ?? Math.ceil(r.assigned_evacuees * 0.5)
    }
    return t
  }, [scopedRows])

  const [customPeople, setCustomPeople] = useState<number | null>(null)
  const effectivePeople = customPeople ?? scopedTotals.evacuees

  const [waterRate, setWaterRate] = useState(DEFAULT_RATES.waterPerPersonPerDay)
  const [foodRate, setFoodRate] = useState(DEFAULT_RATES.foodPerPersonPerDay)
  const [medRate, setMedRate] = useState(DEFAULT_RATES.medKitsPerPerson)

  const [customStock, setCustomStock] = useState<Partial<{
    food_meals: number
    water_liters: number
    medical_kits: number
  }>>({})

  const availFood = customStock.food_meals ?? scopedTotals.foodAvail
  const availWater = customStock.water_liters ?? scopedTotals.waterAvail
  const availMed = customStock.medical_kits ?? scopedTotals.medAvail

  const bufferMult = 1 + bufferPct / 100

  const balanceRows = useMemo(() => {
    const reqWater = Math.ceil(effectivePeople * waterRate * durationDays * bufferMult)
    const reqFood = Math.ceil(effectivePeople * foodRate * durationDays * bufferMult)
    const reqMed = Math.ceil(effectivePeople * medRate * bufferMult)

    const items = [
      {
        key: 'food_meals' as const,
        label: 'Food (Ready-to-Eat Meals)',
        shortLabel: 'Food Meals',
        unit: 'meals',
        icon: Utensils,
        color: '#38bdf8',
        required: reqFood,
        available: availFood,
        formula: `ceil(${formatNumber(effectivePeople)} × ${foodRate} meals/day × ${durationDays}d × ${bufferMult.toFixed(2)})`,
      },
      {
        key: 'water_liters' as const,
        label: 'Drinking Water',
        shortLabel: 'Water (L)',
        unit: 'L',
        icon: Droplets,
        color: '#06b6d4',
        required: reqWater,
        available: availWater,
        formula: `ceil(${formatNumber(effectivePeople)} × ${waterRate} L/day × ${durationDays}d × ${bufferMult.toFixed(2)})`,
      },
      {
        key: 'medical_kits' as const,
        label: 'Medical Supplies (ORS / Kits)',
        shortLabel: 'Med Kits',
        unit: 'kits',
        icon: HeartPulse,
        color: '#a78bfa',
        required: reqMed,
        available: availMed,
        formula: `ceil(${formatNumber(effectivePeople)} × ${medRate} kits/person × ${bufferMult.toFixed(2)})`,
      },
    ]

    return items.map((it) => {
      const diff = it.available - it.required
      return {
        ...it,
        shortage: diff < 0 ? Math.abs(diff) : 0,
        surplus: diff >= 0 ? diff : 0,
      }
    })
  }, [effectivePeople, waterRate, foodRate, medRate, durationDays, bufferMult, availFood, availWater, availMed])

  const shortageCount = balanceRows.filter((r) => r.shortage > 0).length

  const chartData = useMemo(() => {
    const slice = scopedRows.slice(0, 12)
    const labels = makeUniqueChartLabels(slice.map((r) => r.shelter_name), 14)
    return slice.map((r, i) => ({
      name: labels[i],
      fullName: `${r.shelter_name} (${r.district}, ${r.state})`,
      water: r.water_required,
      meals: r.food_required,
    }))
  }, [scopedRows])

  const handleResetAll = () => {
    setCustomPeople(null)
    setWaterRate(DEFAULT_RATES.waterPerPersonPerDay)
    setFoodRate(DEFAULT_RATES.foodPerPersonPerDay)
    setMedRate(DEFAULT_RATES.medKitsPerPerson)
    setCustomStock({})
    onDurationChange(3)
    onBufferChange(0)
  }

  const exportCsv = () => {
    const header = [
      'Shelter',
      'State',
      'District',
      'Assigned Evacuees',
      'Food Required',
      'Food Available',
      'Food Shortage',
      'Water Required (L)',
      'Water Available (L)',
      'Water Shortage (L)',
      'Medical Kits Required',
    ]
    const rows = scopedRows.map((r) => [
      csvCell(r.shelter_name),
      csvCell(r.state),
      csvCell(r.district),
      r.assigned_evacuees,
      r.food_required,
      r.food_available ?? 0,
      r.food_shortage,
      r.water_required,
      r.water_available ?? 0,
      r.water_shortage,
      r.medical_required,
    ])
    const csv = [header.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n')
    downloadBlobFile(
      `cycloneguard-relief-${placeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${durationDays}d.csv`,
      csv,
      'text/csv;charset=utf-8;',
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Relief Management — ${placeLabel}`}
        description={`Automatic food, drinking water, medical, blanket & essential relief planning strictly synced to ${placeLabel}.`}
        badge={
          shortageCount > 0 ? (
            <Badge variant="destructive">
              <AlertTriangle className="h-2.5 w-2.5" /> {shortageCount} supply shortage(s)
            </Badge>
          ) : (
            <Badge variant="success">
              <CheckCircle2 className="h-2.5 w-2.5" /> Inventory sufficient
            </Badge>
          )
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleResetAll}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
          </>
        }
      />

      {/* Scoped Summary Cards */}
      <Card className="border-sky-500/30">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Automatic Relief Summary — {placeLabel}</CardTitle>
              <CardDescription>
                Synced to <strong>{syncPlan?.scenario_name ?? 'active scenario'}</strong> (v{syncPlan?.sync_version ?? 0}) · {scopedRows.length} shelter(s) in jurisdiction · Synthetic demo inventory.
              </CardDescription>
            </div>
            <Badge variant="warning">ILLUSTRATIVE DEMO ASSUMPTIONS</Badge>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-2.5 md:grid-cols-6 text-xs">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
            <div className="text-[10px] text-slate-400">Assigned Evacuees</div>
            <div className="font-mono text-lg font-bold text-white">{formatNumber(scopedTotals.evacuees)}</div>
            <div className="text-[10px] text-slate-500">{placeLabel}</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
            <div className="text-[10px] text-slate-400">Food Req / Stock</div>
            <div className="font-mono text-sm font-bold text-sky-300">
              {formatNumber(scopedTotals.foodReq)} / {formatNumber(scopedTotals.foodAvail)}
            </div>
            <div className={`text-[10px] mt-0.5 ${scopedTotals.foodShort > 0 ? 'text-red-300' : 'text-emerald-300'}`}>
              {scopedTotals.foodShort > 0 ? `Short: ${formatNumber(scopedTotals.foodShort)} meals` : `Surplus: ${formatNumber(scopedTotals.foodSurplus)} meals`}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
            <div className="text-[10px] text-slate-400">Water Req / Stock (L)</div>
            <div className="font-mono text-sm font-bold text-cyan-300">
              {formatNumber(scopedTotals.waterReq)} / {formatNumber(scopedTotals.waterAvail)}
            </div>
            <div className={`text-[10px] mt-0.5 ${scopedTotals.waterShort > 0 ? 'text-red-300' : 'text-emerald-300'}`}>
              {scopedTotals.waterShort > 0 ? `Short: ${formatNumber(scopedTotals.waterShort)} L` : `Surplus: ${formatNumber(scopedTotals.waterSurplus)} L`}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
            <div className="text-[10px] text-slate-400">Medical Kits Req / Stock</div>
            <div className="font-mono text-sm font-bold text-violet-300">
              {formatNumber(scopedTotals.medReq)} / {formatNumber(scopedTotals.medAvail)}
            </div>
            <div className={`text-[10px] mt-0.5 ${scopedTotals.medShort > 0 ? 'text-red-300' : 'text-emerald-300'}`}>
              {scopedTotals.medShort > 0 ? `Short: ${formatNumber(scopedTotals.medShort)} kits` : `Surplus: ${formatNumber(scopedTotals.medSurplus)} kits`}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
            <div className="text-[10px] text-slate-400">Blankets Required</div>
            <div className="font-mono text-lg font-bold text-amber-300">{formatNumber(scopedTotals.blanketsReq)}</div>
            <div className="text-[10px] text-slate-500">1/person (est.)</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
            <div className="text-[10px] text-slate-400">Essential Packs</div>
            <div className="font-mono text-lg font-bold text-emerald-300">{formatNumber(scopedTotals.essentialsReq)}</div>
            <div className="text-[10px] text-slate-500">0.5/person (est.)</div>
          </div>
        </CardContent>
      </Card>

      {/* Configurable Inputs */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Demand &amp; Consumption Assumptions — {placeLabel}</CardTitle>
          <CardDescription>
            Adjust planning ratios or test stock levels without affecting unrelated jurisdictions.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6 items-end">
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-slate-400 flex items-center justify-between">
              <span>People</span>
              {customPeople !== null && (
                <button
                  type="button"
                  onClick={() => setCustomPeople(null)}
                  className="cursor-pointer inline-flex items-center gap-0.5 text-[9px] text-sky-400 hover:text-sky-300"
                >
                  <RefreshCw className="h-2.5 w-2.5" /> Sync
                </button>
              )}
            </label>
            <Input
              type="number"
              min={0}
              max={500000}
              value={effectivePeople}
              onChange={(e) => setCustomPeople(Math.max(0, Number(e.target.value) || 0))}
              className="font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-slate-400">Duration (days)</label>
            <Input
              type="number"
              min={1}
              max={30}
              value={durationDays}
              onChange={(e) => onDurationChange(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
              className="font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-slate-400">Buffer (%)</label>
            <Input
              type="number"
              min={0}
              max={100}
              step={5}
              value={bufferPct}
              onChange={(e) => onBufferChange(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              className="font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-slate-400">Water (L/person/day)</label>
            <Input
              type="number"
              min={0.5}
              max={20}
              step={0.5}
              value={waterRate}
              onChange={(e) => setWaterRate(Math.max(0, Number(e.target.value) || 0))}
              className="font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-slate-400">Food (meals/person/day)</label>
            <Input
              type="number"
              min={1}
              max={5}
              step={0.5}
              value={foodRate}
              onChange={(e) => setFoodRate(Math.max(0, Number(e.target.value) || 0))}
              className="font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-slate-400">Med Kits / person</label>
            <Input
              type="number"
              min={0.01}
              max={2}
              step={0.05}
              value={medRate}
              onChange={(e) => setMedRate(Math.max(0, Number(e.target.value) || 0))}
              className="font-mono"
            />
          </div>
        </CardContent>
      </Card>

      {/* Required vs Available Balance Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Required Quantity vs. Available Inventory — {placeLabel}</CardTitle>
          <CardDescription>Live formulas calculated strictly for {placeLabel}.</CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-y border-slate-800 bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Supply Category &amp; Formula</th>
                <th className="px-3 py-2.5 text-right">Required</th>
                <th className="px-3 py-2.5 text-right">Available (Edit)</th>
                <th className="px-3 py-2.5 text-right">Shortage</th>
                <th className="px-4 py-2.5 text-right">Surplus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {balanceRows.map((row) => {
                const Icon = row.icon
                return (
                  <tr key={row.key} className="hover:bg-slate-800/35 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 font-semibold text-slate-100">
                        <Icon className="h-4 w-4 shrink-0" style={{ color: row.color }} />
                        {row.label}
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-slate-400">
                        Formula: {row.formula}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-sm font-bold text-white whitespace-nowrap">
                      {formatNumber(row.required)} <span className="text-[10px] font-normal text-slate-400">{row.unit}</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Input
                          type="number"
                          min={0}
                          step={row.key === 'medical_kits' ? 50 : 1000}
                          value={row.available}
                          onChange={(e) =>
                            setCustomStock((prev) => ({
                              ...prev,
                              [row.key]: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          className="w-28 text-right font-mono h-8"
                        />
                        <span className="text-[10px] text-slate-400 w-9 text-left">{row.unit}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      {row.shortage > 0 ? (
                        <Badge variant="destructive" className="font-mono text-[11px]">
                          -{formatNumber(row.shortage)} {row.unit}
                        </Badge>
                      ) : (
                        <span className="font-mono text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {row.surplus > 0 ? (
                        <Badge variant="success" className="font-mono text-[11px]">
                          +{formatNumber(row.surplus)} {row.unit}
                        </Badge>
                      ) : (
                        <span className="font-mono text-slate-600">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Core Supply Gap Check — {placeLabel}</CardTitle>
            <CardDescription className="mt-1">Required vs. Available Food (meal portions) &amp; Drinking Water (litres).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 pt-0">
            <div className="h-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={balanceRows.slice(0, 2).map((r) => ({
                    name: r.shortLabel,
                    Required: r.required,
                    Available: r.available,
                  }))}
                  margin={{ top: 14, right: 20, left: 16, bottom: 26 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#e2e8f0', fontSize: 12 }} axisLine={{ stroke: '#334155' }} tickLine={false} />
                  <YAxis tick={{ fill: '#cbd5e1', fontSize: 11 }} axisLine={false} tickLine={false} label={{ value: 'Meals / L', angle: -90, position: 'insideLeft', fill: '#94a3b8', fontSize: 12 }} />
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }} />
                  <Bar dataKey="Required" fill="#f97316" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Available" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="rounded-lg border border-slate-800/90 bg-slate-950/75 px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-200">
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-orange-500" /> Orange: Projected requirement</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-emerald-500" /> Green: Available stock</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Water &amp; Meal Demand by Shelter — {placeLabel}</CardTitle>
            <CardDescription className="mt-1">Only shelters inside {placeLabel} ({scopedRows.length} active).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 pt-0">
            {chartData.length === 0 ? (
              <div className="h-[340px] flex items-center justify-center text-xs text-slate-400">
                No active relief demand in {placeLabel} for this scenario.
              </div>
            ) : (
              <>
                <div style={{ height: Math.max(400, chartData.length * 36 + 52) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} layout="vertical" margin={{ top: 10, right: 24, left: 10, bottom: 38 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fill: '#cbd5e1', fontSize: 11 }}
                        axisLine={{ stroke: '#334155' }}
                        tickLine={false}
                        label={{ value: 'Meal portions / Litres', position: 'insideBottom', offset: -22, fill: '#94a3b8', fontSize: 12 }}
                      />
                      <YAxis type="category" dataKey="name" width={190} tick={{ fill: '#e2e8f0', fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
                      <Tooltip
                        contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }}
                        labelFormatter={(_lbl, payload) => String(payload?.[0]?.payload?.fullName ?? _lbl)}
                      />
                      <Bar dataKey="water" name="Water (L)" fill="#38bdf8" radius={[0, 4, 4, 0]} barSize={13} />
                      <Bar dataKey="meals" name="Meals" fill="#10b981" radius={[0, 4, 4, 0]} barSize={13} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-slate-950/75 px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-200">
                  <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-sky-400" /> Blue: Drinking water demand (litres)</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-emerald-500" /> Green: Food demand (meal portions)</span>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Per-Shelter Dispatch Manifest (All 36 States & UTs for ADMIN; Strictly Scoped Otherwise) */}
      <Card>
        <CardHeader className="pb-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle>
              Per-Shelter Dispatch Manifest — {placeLabel}{' '}
              <span className="text-xs font-mono font-normal text-sky-300">
                ({useAllDistrictsMode ? `${formatNumber(scopedRows.length)} of ${formatNumber(natTotal)}` : scopedRows.length})
              </span>
            </CardTitle>
            <CardDescription>
              {useAllDistrictsMode
                ? `All-district relief stock & shortage status across ${placeLabel} (reproducible demo dataset).`
                : `Synced automatically to ${placeLabel} active cyclone shelter assignments.`}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => {
                  setDatasetMode('national')
                  setNatOffset(0)
                }}
                className={`cursor-pointer rounded px-2 py-1 font-medium ${
                  datasetMode === 'national' ? 'bg-sky-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                {isSuperAdmin ? 'All 36 States & UTs' : `All Districts (${availableDistricts.length || 'State'})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDatasetMode('active')
                  setStateFilter('ALL')
                  setDistrictFilter('ALL')
                }}
                className={`cursor-pointer rounded px-2 py-1 font-medium ${
                  datasetMode === 'active' ? 'bg-amber-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                }`}
              >
                Active Storm
              </button>
            </div>
            {isSuperAdmin && useAllDistrictsMode && (
              <select
                value={stateFilter}
                onChange={(e) => {
                  setStateFilter(e.target.value)
                  setDistrictFilter('ALL')
                  setNatOffset(0)
                }}
                className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
              >
                <option value="ALL">All 36 States &amp; UTs</option>
                {ALL_CORRIDOR_STATES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            )}
            {useAllDistrictsMode && !scopedDistrict && availableDistricts.length > 1 && (
              <select
                value={districtFilter}
                onChange={(e) => {
                  setDistrictFilter(e.target.value)
                  setNatOffset(0)
                }}
                className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100 max-w-[200px]"
              >
                <option value="ALL">All Districts ({availableDistricts.length})</option>
                {availableDistricts.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            )}
            {useAllDistrictsMode && natTotal > (isSuperAdmin && stateFilter === 'ALL' ? 100 : 250) && (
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
          </div>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-y border-slate-800 bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Shelter</th>
                <th className="px-3 py-2.5">District / State</th>
                <th className="px-3 py-2.5 text-right">Evacuees</th>
                <th className="px-3 py-2.5 text-right">Food Req</th>
                <th className="px-3 py-2.5 text-right">Food Stock</th>
                <th className="px-3 py-2.5 text-right">Water Req (L)</th>
                <th className="px-3 py-2.5 text-right">Water Stock (L)</th>
                <th className="px-3 py-2.5 text-right">Med Kits</th>
                <th className="px-4 py-2.5 text-right">Shortage Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {scopedRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No active shelter relief dispatches in {placeLabel} under the current scenario.
                  </td>
                </tr>
              ) : (
                scopedRows.map((r) => (
                  <tr key={r.shelter_id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-slate-100">{r.shelter_name}</td>
                    <td className="px-3 py-2.5 text-[11px] text-slate-300">{r.district}, {r.state}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-200">{formatNumber(r.assigned_evacuees)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-sky-300">{formatNumber(r.food_required)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-300">{formatNumber(r.food_available ?? 0)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-cyan-300">{formatNumber(r.water_required)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-300">{formatNumber(r.water_available ?? 0)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-violet-300">{formatNumber(r.medical_required)}</td>
                    <td className="px-4 py-2.5 text-right">
                      {r.food_shortage > 0 || r.water_shortage > 0 || r.medical_shortage > 0 ? (
                        <Badge variant="destructive" className="text-[9px]">Shortage</Badge>
                      ) : (
                        <Badge variant="success" className="text-[9px]">Covered</Badge>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  )
}
