import { useMemo, useState } from 'react'
import { Droplets, HeartPulse, Plus, Search, Shield, Zap } from 'lucide-react'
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
import type { OptimizationPlan, Shelter } from '@/lib/types'
import { formatNumber } from '@/lib/utils'

interface ShelterManagementPageProps {
  shelters: Shelter[]
  plan: OptimizationPlan
  capacityOverrides: Record<string, number>
  onUpdateCapacity: (shelterId: string, capacity: number) => void
  onToggleAmenity: (shelterId: string, key: 'has_medical' | 'has_generator' | 'has_water_plant') => void
  onAddShelter: (shelter: Shelter) => void
  onResetOverrides: () => void
}

export function ShelterManagementPage({
  shelters,
  plan,
  capacityOverrides,
  onUpdateCapacity,
  onToggleAmenity,
  onAddShelter,
  onResetOverrides,
}: ShelterManagementPageProps) {
  const [search, setSearch] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState('Community Hall')
  const [newCap, setNewCap] = useState('800')
  const [newElev, setNewElev] = useState('45')

  const utilMap = useMemo(
    () => new Map(plan.shelter_utilization.map((u) => [u.shelter_id, u])),
    [plan.shelter_utilization],
  )

  const filtered = shelters.filter(
    (s) =>
      !search.trim() ||
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.type.toLowerCase().includes(search.toLowerCase()),
  )

  const totalCap = shelters.reduce((acc, s) => acc + (capacityOverrides[s.id] ?? s.capacity), 0)
  const totalOcc = plan.shelter_utilization.reduce((acc, u) => acc + u.total_occupancy, 0)
  const totalHeadroom = Math.max(0, totalCap - totalOcc)
  const medReady = shelters.filter((s) => s.has_medical).length

  const chartData = shelters.map((s) => {
    const u = utilMap.get(s.id)
    const cap = capacityOverrides[s.id] ?? s.capacity
    return {
      name: s.name.split(' ')[0],
      assigned: u?.total_occupancy ?? s.current_occupancy,
      capacity: cap,
    }
  })

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    onAddShelter({
      id: `s-custom-${Date.now()}`,
      name: newName.trim(),
      type: newType.trim() || 'Civic Shelter',
      lat: 12.88 + (Math.random() - 0.5) * 0.08,
      lng: 74.89 + (Math.random() - 0.5) * 0.04,
      capacity: Math.max(100, Number(newCap) || 800),
      current_occupancy: 0,
      elevation_m: Math.max(10, Number(newElev) || 40),
      has_medical: true,
      has_generator: true,
      has_water_plant: true,
    })
    setNewName('')
    setShowAdd(false)
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Shelter Management"
        description="Adjust live shelter capacities to trigger instant OR-Tools reallocation across Mangaluru."
        badge={
          Object.keys(capacityOverrides).length > 0 ? (
            <Badge variant="warning">{Object.keys(capacityOverrides).length} capacity override(s)</Badge>
          ) : (
            <Badge variant="success">{shelters.length} elevated hubs</Badge>
          )
        }
        actions={
          <>
            {Object.keys(capacityOverrides).length > 0 && (
              <Button variant="outline" size="sm" onClick={onResetOverrides}>
                Reset Capacities
              </Button>
            )}
            <Button size="sm" onClick={() => setShowAdd((v) => !v)}>
              <Plus className="h-3.5 w-3.5" /> Add Shelter
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Total Capacity"
          value={formatNumber(totalCap)}
          sub="Across elevated inland facilities"
          icon={<Shield className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label="Projected Occupancy"
          value={formatNumber(totalOcc)}
          sub={`${totalCap > 0 ? ((totalOcc / totalCap) * 100).toFixed(1) : 0}% network load`}
          icon={<Shield className="h-4 w-4" />}
          accent={totalOcc / Math.max(totalCap, 1) > 0.9 ? 'amber' : 'emerald'}
        />
        <StatCard
          label="Headroom Available"
          value={formatNumber(totalHeadroom)}
          sub="Remaining surge beds"
          icon={<Shield className="h-4 w-4" />}
          accent="emerald"
        />
        <StatCard
          label="Medical-Ready Hubs"
          value={`${medReady} / ${shelters.length}`}
          sub="Equipped with first-aid & triage"
          icon={<HeartPulse className="h-4 w-4" />}
          accent="violet"
        />
      </div>

      {showAdd && (
        <Card className="border-sky-500/40">
          <CardHeader className="pb-2">
            <CardTitle>Register Standby Inland Shelter</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAdd} className="grid grid-cols-1 gap-3 sm:grid-cols-5 items-end">
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[10px] text-slate-400">Facility Name</label>
                <Input placeholder="e.g., Bejai High School Relief Hub" value={newName} onChange={(e) => setNewName(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] text-slate-400">Type</label>
                <Input value={newType} onChange={(e) => setNewType(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] text-slate-400">Capacity / Elev (m)</label>
                <div className="flex gap-1.5">
                  <Input type="number" min={100} value={newCap} onChange={(e) => setNewCap(e.target.value)} />
                  <Input className="w-16" type="number" value={newElev} onChange={(e) => setNewElev(e.target.value)} />
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="sm" className="flex-1">Add</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setShowAdd(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Occupancy Chart */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Capacity vs. Projected Occupancy</CardTitle>
          <CardDescription>Lower a shelter&apos;s capacity slider below to watch the optimizer rebalance evacuees.</CardDescription>
        </CardHeader>
        <CardContent className="h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 4, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }}
              />
              <Bar dataKey="capacity" name="Total Capacity" fill="#334155" radius={[3, 3, 0, 0]} />
              <Bar dataKey="assigned" name="Projected Occupancy" fill="#22d3ee" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Search + Shelter Grid */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Inland Shelter Directory
        </span>
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-2.5" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search shelter..." className="pl-8 w-56" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {filtered.map((s) => {
          const u = utilMap.get(s.id)
          const cap = capacityOverrides[s.id] ?? s.capacity
          const occ = u?.total_occupancy ?? s.current_occupancy
          const pct = cap > 0 ? Math.min(100, Math.round((occ / cap) * 100)) : 0
          const barCol = pct >= 95 ? 'bg-red-500' : pct >= 75 ? 'bg-amber-400' : 'bg-emerald-400'
          const isCustom = s.id.startsWith('s-custom-')

          return (
            <Card key={s.id} className="flex flex-col">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="truncate">{s.name}</CardTitle>
                    <CardDescription>{s.type} · Elev. {s.elevation_m}m</CardDescription>
                  </div>
                  <Badge variant={pct >= 95 ? 'destructive' : pct >= 75 ? 'warning' : 'success'} className="font-mono shrink-0">
                    {pct}%
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 flex-1 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <Progress value={pct} indicatorClassName={barCol} />
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{formatNumber(occ)} / {formatNumber(cap)}</span>
                    <span className="font-mono text-sky-300">+{formatNumber(u?.assigned_incoming ?? 0)} new</span>
                  </div>
                </div>

                {!isCustom && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>Adjust capacity</span>
                      <span className="font-mono text-slate-200">{formatNumber(cap)} beds</span>
                    </div>
                    <input
                      type="range"
                      min={200}
                      max={2200}
                      step={50}
                      value={cap}
                      onChange={(e) => onUpdateCapacity(s.id, Number(e.target.value))}
                      className="w-full accent-sky-500 h-1.5 cursor-pointer"
                    />
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    { key: 'has_medical' as const, label: 'Med', icon: HeartPulse, on: s.has_medical },
                    { key: 'has_generator' as const, label: 'Power', icon: Zap, on: s.has_generator },
                    { key: 'has_water_plant' as const, label: 'Water', icon: Droplets, on: s.has_water_plant },
                  ].map((am) => (
                    <button
                      key={am.key}
                      type="button"
                      onClick={() => onToggleAmenity(s.id, am.key)}
                      className={`cursor-pointer inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                        am.on
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-700 bg-slate-900 text-slate-500'
                      }`}
                    >
                      <am.icon className="h-2.5 w-2.5" /> {am.label}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
