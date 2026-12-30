import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  BedDouble,
  CheckCircle2,
  Download,
  Droplets,
  Fuel,
  HeartPulse,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Utensils,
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
import { PageHeader } from '@/components/ui/stat-card'
import type { ReliefReport } from '@/lib/types'
import { formatINR, formatNumber } from '@/lib/utils'

interface ReliefPanelProps {
  relief: ReliefReport
  durationDays: number
  bufferPct: number
  onDurationChange: (days: number) => void
  onBufferChange: (pct: number) => void
}

const ITEM_ICONS: Record<string, typeof Droplets> = {
  water_liters: Droplets,
  food_meals: Utensils,
  medical_kits: HeartPulse,
  hygiene_kits: Package,
  blankets: BedDouble,
  tarpaulins: ShieldAlert,
  vulnerable_care_kits: HeartPulse,
  generator_fuel_l: Fuel,
}

const DEFAULT_INVENTORY = {
  food_meals: 42000,
  water_liters: 85000,
  medical_kits: 1400,
}

const DEFAULT_RATES = {
  waterPerPersonPerDay: 3.0,
  foodPerPersonPerDay: 2.0,
  medKitsPerPerson: 0.15,
}

export function ReliefPanel({
  relief,
  durationDays,
  bufferPct,
  onDurationChange,
  onBufferChange,
}: ReliefPanelProps) {
  const [customPeople, setCustomPeople] = useState<number | null>(null)
  const effectivePeople = customPeople ?? relief.total_people_served

  const [waterRate, setWaterRate] = useState(DEFAULT_RATES.waterPerPersonPerDay)
  const [foodRate, setFoodRate] = useState(DEFAULT_RATES.foodPerPersonPerDay)
  const [medRate, setMedRate] = useState(DEFAULT_RATES.medKitsPerPerson)

  const [inventory, setInventory] = useState(DEFAULT_INVENTORY)
  const [inventorySource, setInventorySource] = useState<'defaults' | 'api'>('defaults')

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const res = await fetch('/api/inventory')
        if (!res.ok) return
        const data = (await res.json()) as {
          items: { item_key: string; stock_quantity: number }[]
        }
        if (!active || !data.items?.length) return
        const summed = { ...DEFAULT_INVENTORY }
        const seen = new Set<string>()
        for (const row of data.items) {
          if (row.item_key in summed) {
            const k = row.item_key as keyof typeof summed
            if (!seen.has(k)) {
              summed[k] = 0
              seen.add(k)
            }
            summed[k] += Number(row.stock_quantity) || 0
          }
        }
        setInventory(summed)
        setInventorySource('api')
      } catch {
        // Keep realistic defaults silently when offline
      }
    })()
    return () => {
      active = false
    }
  }, [])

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
        available: inventory.food_meals,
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
        available: inventory.water_liters,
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
        available: inventory.medical_kits,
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
  }, [effectivePeople, waterRate, foodRate, medRate, durationDays, bufferMult, inventory])

  const shortageCount = balanceRows.filter((r) => r.shortage > 0).length

  const handleResetAll = () => {
    setCustomPeople(null)
    setWaterRate(DEFAULT_RATES.waterPerPersonPerDay)
    setFoodRate(DEFAULT_RATES.foodPerPersonPerDay)
    setMedRate(DEFAULT_RATES.medKitsPerPerson)
    onDurationChange(3)
    onBufferChange(15)
    setInventory(DEFAULT_INVENTORY)
  }

  const exportCsv = () => {
    const header = [
      'Shelter',
      'Total Evacuees',
      'Incoming Assigned',
      'Vulnerable',
      'Water (L)',
      'Meals',
      'Med Kits',
      'Hygiene Kits',
      'Blankets',
      'Tarpaulins',
      'Care Packs',
      'Fuel (L)',
    ]
    const rows = relief.per_shelter.map((r) => [
      `"${r.shelter_name}"`,
      r.evacuees,
      r.incoming,
      r.vulnerable,
      r.water_liters,
      r.food_meals,
      r.medical_kits,
      r.hygiene_kits,
      r.blankets,
      r.tarpaulins,
      r.vulnerable_care_kits,
      r.generator_fuel_l,
    ])
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `cycloneguard-relief-${durationDays}d.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Relief Calculator & Supply Management"
        description="Estimate food, drinking water, and medical requirements with configurable assumptions, formulas & editable inventory."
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

      {/* Configurable Inputs & Assumptions */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Demand &amp; Consumption Assumptions</CardTitle>
              <CardDescription>
                Defaults follow simplified Sphere minimums. Edit any value to recalculate shortage/surplus instantly.
              </CardDescription>
            </div>
            <div className="rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-1 text-right">
              <span className="text-[10px] text-slate-400 uppercase mr-2">Plan Est.</span>
              <span className="font-mono text-xs font-bold text-emerald-300">
                {formatINR(relief.estimated_cost_inr)}
              </span>
            </div>
          </div>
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
              max={100000}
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
            <label className="text-[10px] font-medium text-slate-400">Water (L / person / day)</label>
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
            <label className="text-[10px] font-medium text-slate-400">Food (meals / person / day)</label>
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
            <label className="text-[10px] font-medium text-slate-400">Med Kits (per person)</label>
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

      {/* Core Inventory Balance: Required vs Available, Shortage, Surplus + Formulas */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Required Quantity vs. Available Inventory</CardTitle>
              <CardDescription>
                Edit the <strong>Available Inventory</strong> inputs directly to test stockouts or incoming shipments.
                {inventorySource === 'api' && ' Initial values loaded from /api/inventory.'}
              </CardDescription>
            </div>
            <Badge variant="secondary">Live Formulas Shown</Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-y border-slate-800 bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Supply Category &amp; Formula</th>
                  <th className="px-3 py-2.5 text-right">Required</th>
                  <th className="px-3 py-2.5 text-right">Available Inventory (Edit)</th>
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
                        {formatNumber(row.required)}{' '}
                        <span className="text-[10px] font-normal text-slate-400">{row.unit}</span>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Input
                            type="number"
                            min={0}
                            step={row.key === 'medical_kits' ? 50 : 1000}
                            value={row.available}
                            onChange={(e) =>
                              setInventory((prev) => ({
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
          </div>
        </CardContent>
      </Card>

      {/* Supply Totals Grid */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {relief.summary_items.map((item) => {
          const Icon = ITEM_ICONS[item.key] ?? Package
          return (
            <Card key={item.key}>
              <CardContent className="p-3.5">
                <div className="flex items-center justify-between text-slate-400 mb-1.5">
                  <span className="text-[11px] font-medium">{item.label}</span>
                  <Icon className="h-4 w-4 text-sky-400" />
                </div>
                <div className="font-mono text-xl font-bold text-white">
                  {formatNumber(item.quantity)}
                  <span className="ml-1 text-xs font-normal text-slate-400">{item.unit}</span>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Charts Row: Required vs Available & Per-Shelter Water/Meals */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Core Supply Gap Check (Required vs. Available)</CardTitle>
            <CardDescription>Instant visual comparison for Food &amp; Drinking Water stock.</CardDescription>
          </CardHeader>
          <CardContent className="h-[230px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={balanceRows.slice(0, 2).map((r) => ({
                  name: r.shortLabel,
                  Required: r.required,
                  Available: r.available,
                }))}
                margin={{ top: 4, right: 12, left: -8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Required" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Available" fill="#10b981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {relief.per_shelter.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Water &amp; Meal Demand by Shelter</CardTitle>
              <CardDescription>{durationDays}-day allocation including +{bufferPct}% buffer.</CardDescription>
            </CardHeader>
            <CardContent className="h-[230px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={relief.per_shelter.map((r) => ({
                    name: r.shelter_name.split(' ')[0],
                    water: r.water_liters,
                    meals: r.food_meals,
                  }))}
                  margin={{ top: 4, right: 12, left: -8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="water" name="Water (L)" fill="#06b6d4" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="meals" name="Meals" fill="#0ea5e9" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Per-shelter Breakdown Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Per-Shelter Dispatch Manifest</CardTitle>
          <CardDescription>
            Quantities dynamically update whenever evacuation routes or road closures change.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-y border-slate-800 bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Shelter</th>
                  <th className="px-3 py-2.5 text-right">Evacuees</th>
                  <th className="px-3 py-2.5 text-right">Vulnerable</th>
                  <th className="px-3 py-2.5 text-right">Water (L)</th>
                  <th className="px-3 py-2.5 text-right">Meals</th>
                  <th className="px-3 py-2.5 text-right">Med Kits</th>
                  <th className="px-3 py-2.5 text-right">Hygiene</th>
                  <th className="px-3 py-2.5 text-right">Blankets</th>
                  <th className="px-3 py-2.5 text-right">Care Packs</th>
                  <th className="px-4 py-2.5 text-right">Fuel (L)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {relief.per_shelter.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-slate-400">
                      No active shelter assignments under the current road closure configuration.
                    </td>
                  </tr>
                ) : (
                  relief.per_shelter.map((r) => (
                    <tr key={r.shelter_id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-2.5 font-medium text-slate-100">
                        {r.shelter_name}
                        <span className="ml-2 text-[10px] text-sky-400">+{formatNumber(r.incoming)}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-200">{formatNumber(r.evacuees)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-amber-300">{formatNumber(r.vulnerable)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-cyan-300">{formatNumber(r.water_liters)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-200">{formatNumber(r.food_meals)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-200">{formatNumber(r.medical_kits)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-200">{formatNumber(r.hygiene_kits)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-200">{formatNumber(r.blankets)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-200">{formatNumber(r.vulnerable_care_kits)}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-300">{formatNumber(r.generator_fuel_l)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
