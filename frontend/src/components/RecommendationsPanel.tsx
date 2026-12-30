import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Package,
  Route,
  ShieldAlert,
  Sparkles,
  Truck,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type {
  CompletionTimeMetrics,
  OptimizationRecommendation,
  ReliefDispatchItem,
} from '@/lib/types'
import { formatNumber } from '@/lib/utils'

interface RecommendationsPanelProps {
  recommendations: OptimizationRecommendation[]
  completion?: CompletionTimeMetrics | null
  dispatches?: ReliefDispatchItem[]
  compact?: boolean
}

const CATEGORY_ICON: Record<string, typeof Sparkles> = {
  priority: ShieldAlert,
  routing: Route,
  capacity: AlertTriangle,
  shelter: AlertTriangle,
  replanning: Route,
  relief: Package,
  nominal: CheckCircle2,
}

export function RecommendationsPanel({
  recommendations,
  completion,
  dispatches = [],
  compact = false,
}: RecommendationsPanelProps) {
  const shownRecs = compact ? recommendations.slice(0, 5) : recommendations

  return (
    <Card className="border-sky-500/30">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Sparkles className="h-4 w-4 text-sky-400" />
              AI / OPTIMIZATION RECOMMENDATIONS
            </CardTitle>
            <CardDescription>
              Dynamically generated from live village hazard, road closure, shelter capacity &amp; relief calculations.
            </CardDescription>
          </div>
          {completion && (
            <Badge variant="default" className="font-mono">
              <Clock className="h-2.5 w-2.5" /> Est. Completion: {completion.estimated_completion_min} min
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {shownRecs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700 p-4 text-center text-xs text-slate-400">
            Click <strong>GENERATE OPTIMIZED EVACUATION PLAN</strong> to compute actionable recommendations.
          </div>
        ) : (
          <div className={`grid grid-cols-1 gap-2 ${compact ? '' : 'md:grid-cols-2'}`}>
            {shownRecs.map((rec) => {
              const Icon = CATEGORY_ICON[rec.category] ?? Info
              const tone =
                rec.severity === 'critical'
                  ? 'border-red-500/40 bg-red-950/25'
                  : rec.severity === 'warning'
                    ? 'border-amber-500/35 bg-amber-950/20'
                    : 'border-sky-500/25 bg-sky-950/15'
              return (
                <div key={rec.id} className={`rounded-lg border p-2.5 text-xs ${tone}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-start gap-1.5 font-semibold text-slate-100">
                      <Icon className="h-3.5 w-3.5 shrink-0 mt-0.5 text-sky-300" />
                      {rec.title}
                    </span>
                    <Badge
                      variant={
                        rec.severity === 'critical'
                          ? 'destructive'
                          : rec.severity === 'warning'
                            ? 'warning'
                            : 'secondary'
                      }
                      className="text-[9px] shrink-0"
                    >
                      {rec.action_label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">{rec.detail}</p>
                </div>
              )
            })}
          </div>
        )}

        {!compact && dispatches.length > 0 && (
          <div className="pt-1">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Truck className="h-3.5 w-3.5 text-emerald-400" />
              Automatic Depot → Shelter Relief Dispatches ({dispatches.length})
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-950/70 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3 py-1.5">Source Depot</th>
                    <th className="px-3 py-1.5">Destination Shelter</th>
                    <th className="px-3 py-1.5">Item</th>
                    <th className="px-3 py-1.5 text-right">Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {dispatches.slice(0, 8).map((d, i) => (
                    <tr key={`${d.to_shelter}-${d.item_key}-${i}`}>
                      <td className="px-3 py-1.5 text-slate-300">{d.from_source}</td>
                      <td className="px-3 py-1.5 text-sky-300 font-medium">{d.to_shelter}</td>
                      <td className="px-3 py-1.5 text-slate-200">{d.item_label}</td>
                      <td className="px-3 py-1.5 text-right font-mono text-emerald-300 font-semibold">
                        {formatNumber(d.quantity)} {d.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
