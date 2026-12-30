import { useMemo, useState } from 'react'
import { AlertTriangle, MapPin, Plus, Search, Trash2, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { PageHeader, StatCard } from '@/components/ui/stat-card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { OptimizationPlan, Village, Vulnerability } from '@/lib/types'
import { formatNumber } from '@/lib/utils'

interface VillageManagementPageProps {
  villages: Village[]
  plan: OptimizationPlan
  onUpdateVillage: (id: string, patch: Partial<Village>) => void
  onAddVillage: (village: Village) => void
  onDeleteVillage: (id: string) => void
}

const VULN_BADGE: Record<Vulnerability, 'destructive' | 'warning' | 'default'> = {
  critical: 'destructive',
  high: 'warning',
  moderate: 'default',
}

export function VillageManagementPage({
  villages,
  plan,
  onUpdateVillage,
  onAddVillage,
  onDeleteVillage,
}: VillageManagementPageProps) {
  const [search, setSearch] = useState('')
  const [riskFilter, setRiskFilter] = useState<'all' | Vulnerability>('all')
  const [showAdd, setShowAdd] = useState(false)

  const [newName, setNewName] = useState('')
  const [newZone, setNewZone] = useState('Coastal Belt')
  const [newPop, setNewPop] = useState('1200')
  const [newTarget, setNewTarget] = useState('500')
  const [newRisk, setNewRisk] = useState<Vulnerability>('high')
  const [newElev, setNewElev] = useState('4.0')

  const assignedMap = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of plan.assignments) {
      m.set(a.village_id, (m.get(a.village_id) ?? 0) + a.evacuees)
    }
    return m
  }, [plan.assignments])

  const filtered = useMemo(() => {
    return villages.filter((v) => {
      const matchRisk = riskFilter === 'all' || v.vulnerability === riskFilter
      const q = search.trim().toLowerCase()
      const matchQuery = !q || v.name.toLowerCase().includes(q) || v.zone.toLowerCase().includes(q)
      return matchRisk && matchQuery
    })
  }, [villages, search, riskFilter])

  const totalPop = villages.reduce((s, v) => s + v.population, 0)
  const totalTarget = villages.reduce((s, v) => s + v.evac_target, 0)
  const totalVuln = villages.reduce((s, v) => s + Math.round(v.evac_target * v.vulnerable_share), 0)

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    const id = `v-custom-${Date.now()}`
    onAddVillage({
      id,
      name: newName.trim(),
      zone: newZone.trim() || 'Coastal Belt',
      lat: 12.9 + (Math.random() - 0.5) * 0.12,
      lng: 74.81 + (Math.random() - 0.5) * 0.02,
      population: Math.max(50, Number(newPop) || 1000),
      evac_target: Math.max(10, Number(newTarget) || 400),
      vulnerable_share: 0.28,
      vulnerability: newRisk,
      elevation_m: Math.max(0.5, Number(newElev) || 4.0),
      surge_risk_m: newRisk === 'critical' ? 3.0 : newRisk === 'high' ? 2.4 : 1.6,
      notes: 'Custom zone added from Village Management (client demo layer).',
    })
    setNewName('')
    setShowAdd(false)
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Village Management"
        description="Monitor vulnerable coastal & estuary settlements across Mangaluru and adjust evacuation targets."
        badge={<Badge variant="default">{villages.length} monitored zones</Badge>}
        actions={
          <Button size="sm" onClick={() => setShowAdd((v) => !v)}>
            <Plus className="h-3.5 w-3.5" /> Add Coastal Zone
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Total Population"
          value={formatNumber(totalPop)}
          sub="Across coastal & riverfront belts"
          icon={<Users className="h-4 w-4" />}
          accent="cyan"
        />
        <StatCard
          label="Evacuation Target"
          value={formatNumber(totalTarget)}
          sub="Priority baseline evacuees"
          icon={<MapPin className="h-4 w-4" />}
          accent="amber"
        />
        <StatCard
          label="Critical Zones"
          value={villages.filter((v) => v.vulnerability === 'critical').length}
          sub="Sandbar & surge exposure > 2.8m"
          icon={<AlertTriangle className="h-4 w-4" />}
          accent="red"
        />
        <StatCard
          label="Vulnerable Individuals"
          value={formatNumber(totalVuln)}
          sub="Elderly, infants & medical priority"
          icon={<Users className="h-4 w-4" />}
          accent="violet"
        />
      </div>

      {showAdd && (
        <Card className="border-sky-500/40">
          <CardHeader className="pb-2">
            <CardTitle>Register New Vulnerable Zone</CardTitle>
            <CardDescription>Added locally to the demonstration registry for planning and visualization.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAdd} className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-6 items-end">
              <div className="space-y-1">
                <label className="text-[10px] font-medium text-slate-400">Zone Name</label>
                <Input placeholder="e.g., Padubidri" value={newName} onChange={(e) => setNewName(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-medium text-slate-400">Sector</label>
                <Input value={newZone} onChange={(e) => setNewZone(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-medium text-slate-400">Population</label>
                <Input type="number" min={50} value={newPop} onChange={(e) => setNewPop(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-medium text-slate-400">Evac Target</label>
                <Input type="number" min={10} value={newTarget} onChange={(e) => setNewTarget(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-medium text-slate-400">Risk / Elev (m)</label>
                <div className="flex gap-1.5">
                  <select
                    value={newRisk}
                    onChange={(e) => setNewRisk(e.target.value as Vulnerability)}
                    className="h-8 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="moderate">Moderate</option>
                  </select>
                  <Input className="w-16" type="number" step="0.1" value={newElev} onChange={(e) => setNewElev(e.target.value)} />
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="sm" className="flex-1">Save</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setShowAdd(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3">
          <div>
            <CardTitle>Settlement Registry</CardTitle>
            <CardDescription>Edit target evacuees or risk level inline to update planning figures.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search village or zone..."
                className="pl-8 w-52"
              />
            </div>
            <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-950 p-0.5">
              {(['all', 'critical', 'high', 'moderate'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setRiskFilter(tier)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-[10px] font-medium capitalize transition-colors ${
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
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Village / Zone</TableHead>
                <TableHead>Risk</TableHead>
                <TableHead className="text-right">Elev / Surge</TableHead>
                <TableHead className="text-right">Population</TableHead>
                <TableHead className="text-right">Evac Target</TableHead>
                <TableHead className="text-right">Assigned</TableHead>
                <TableHead className="text-right">Vulnerable %</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((v) => {
                const assigned = assignedMap.get(v.id) ?? 0
                const isCustom = v.id.startsWith('v-custom-')
                return (
                  <TableRow key={v.id}>
                    <TableCell>
                      <div className="font-semibold text-slate-100">{v.name}</div>
                      <div className="text-[10px] text-slate-400">{v.zone} · {v.lat.toFixed(3)}, {v.lng.toFixed(3)}</div>
                    </TableCell>
                    <TableCell>
                      <select
                        value={v.vulnerability}
                        onChange={(e) =>
                          onUpdateVillage(v.id, { vulnerability: e.target.value as Vulnerability })
                        }
                        className="rounded border border-slate-700/80 bg-slate-950 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-200"
                      >
                        <option value="critical">Critical</option>
                        <option value="high">High</option>
                        <option value="moderate">Moderate</option>
                      </select>
                      <div className="mt-1">
                        <Badge variant={VULN_BADGE[v.vulnerability]}>{v.vulnerability}</Badge>
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono text-[11px]">
                      <span className="text-slate-300">{v.elevation_m}m</span>
                      <span className="text-slate-600"> / </span>
                      <span className="text-amber-300">{v.surge_risk_m}m</span>
                    </TableCell>
                    <TableCell className="text-right font-mono">{formatNumber(v.population)}</TableCell>
                    <TableCell className="text-right">
                      <Input
                        type="number"
                        min={0}
                        max={v.population}
                        value={v.evac_target}
                        onChange={(e) =>
                          onUpdateVillage(v.id, { evac_target: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-20 ml-auto text-right font-mono h-7"
                      />
                    </TableCell>
                    <TableCell className="text-right font-mono text-sky-300 font-semibold">
                      {isCustom ? <span className="text-slate-500 text-[10px]">Registry</span> : formatNumber(assigned)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-amber-300">
                      {Math.round(v.vulnerable_share * 100)}%
                    </TableCell>
                    <TableCell className="text-right">
                      {isCustom ? (
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-red-400" onClick={() => onDeleteVillage(v.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <span className="text-[10px] text-slate-500">Seed</span>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
