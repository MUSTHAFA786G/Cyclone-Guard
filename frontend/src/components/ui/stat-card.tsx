import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface PageHeaderProps {
  title: string
  description: string
  badge?: ReactNode
  actions?: ReactNode
}

export function PageHeader({ title, description, badge, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-bold tracking-tight text-white">{title}</h1>
          {badge}
        </div>
        <p className="mt-0.5 text-xs text-slate-400">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  )
}

interface StatCardProps {
  label: string
  value: string | number
  sub?: string
  icon: ReactNode
  accent?: 'cyan' | 'emerald' | 'amber' | 'red' | 'violet'
  footer?: ReactNode
}

const ACCENT_MAP = {
  cyan: 'border-sky-500/20 text-sky-400 bg-sky-500/10',
  emerald: 'border-emerald-500/20 text-emerald-400 bg-emerald-500/10',
  amber: 'border-amber-500/25 text-amber-400 bg-amber-500/10',
  red: 'border-red-500/25 text-red-400 bg-red-500/10',
  violet: 'border-violet-500/25 text-violet-400 bg-violet-500/10',
}

export function StatCard({ label, value, sub, icon, accent = 'cyan', footer }: StatCardProps) {
  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-900/70 p-3.5 backdrop-blur-sm transition-colors hover:border-slate-700/90">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate">
            {label}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tracking-tight text-white">{value}</div>
          {sub && <div className="mt-0.5 text-[11px] text-slate-400 truncate">{sub}</div>}
        </div>
        <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', ACCENT_MAP[accent])}>
          {icon}
        </div>
      </div>
      {footer && <div className="mt-2.5">{footer}</div>}
    </div>
  )
}
