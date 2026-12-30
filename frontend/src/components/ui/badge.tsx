import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide transition-colors',
  {
    variants: {
      variant: {
        default: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
        secondary: 'border-slate-700 bg-slate-800/80 text-slate-300',
        success: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
        warning: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
        destructive: 'border-red-500/40 bg-red-500/15 text-red-300',
        quantum: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
