import { Download, Droplets, HeartPulse, Package, ShieldAlert, Utensils, Fuel, BedDouble } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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

export function ReliefPanel({
  relief,
  durationDays,
  bufferPct,
  onDurationChange,
  onBufferChange,
}: ReliefPanelProps) {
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
      {/* Controls & headline */}
      <Card>
        <CardContent className="p-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-white">Relief Supply Logistics Calculator</h2>
              <Badge variant="success">{relief.active_shelters} active shelters</Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              {relief.methodology_note} Covers {formatNumber(relief.total_people_served)} total sheltered residents
              ({formatNumber(relief.assigned_from_villages)} newly evacuated).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="min-w-[140px]">
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Duration</span>
                <span className="font-mono text-sky-300 font-semibold">{durationDays} days</span>
              </div>
              <input
                type="range"
                min={1}
                max={14}
                step={1}
                value={durationDays}
                onChange={(e) => onDurationChange(Number(e.target.value))}
                className="w-full accent-sky-500 cursor-pointer"
              />
            </div>
            <div className="min-w-[140px]">
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-400">Buffer</span>
                <span className="font-mono text-emerald-300 font-semibold">+{bufferPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={50}
                step={5}
                value={bufferPct}
                onChange={(e) => onBufferChange(Number(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
            </div>
            <div className="rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-right">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">Est. Procurement</div>
              <div className="font-mono text-sm font-bold text-emerald-300">
                {formatINR(relief.estimated_cost_inr)}
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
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

      {/* Per-Shelter Supply Chart */}
      {relief.per_shelter.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Water &amp; Meal Demand by Shelter</CardTitle>
            <CardDescription>{durationDays}-day allocation including +{bufferPct}% contingency buffer.</CardDescription>
          </CardHeader>
          <CardContent className="h-[220px]">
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
