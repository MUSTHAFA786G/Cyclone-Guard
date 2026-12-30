/**
 * Single source of truth for shelter bed availability and status indicators.
 * Matches backend/inventory_engine.py:compute_bed_status() identically.
 *
 * Strict guarantees:
 *   - occupiedBeds is clamped to [0, totalBeds] (never exceeds capacity).
 *   - availableBeds = max(0, totalBeds - occupiedBeds) (never negative).
 *   - Closed / unavailable / unverified / zero-capacity shelters -> GREY.
 *   - availableBeds === 0 (100% full) -> RED (NEVER GREEN).
 *   - occupancyPct >= 75 -> YELLOW (nearing capacity).
 *   - Otherwise -> GREEN (beds available).
 */

export type BedStatusCode = 'AVAILABLE' | 'NEARING_CAPACITY' | 'FULL' | 'UNAVAILABLE'
export type BedStatusColor = 'GREEN' | 'YELLOW' | 'RED' | 'GREY'

export interface BedStatusInfo {
  totalBeds: number
  occupiedBeds: number
  availableBeds: number
  occupancyPct: number
  status: BedStatusCode
  color: BedStatusColor
  hex: string
  dotClass: string
  barClass: string
  badgeVariant: 'success' | 'warning' | 'destructive' | 'secondary'
  label: string
}

export function getBedStatus(params: {
  totalBeds: number
  occupiedBeds: number
  operationalStatus?: string | null
  verified?: boolean
}): BedStatusInfo {
  const normStatus = (params.operationalStatus ?? 'operational').trim().toLowerCase()
  const totalBeds = Math.max(0, Math.floor(Number(params.totalBeds) || 0))
  const occupiedBeds = Math.max(0, Math.min(totalBeds, Math.floor(Number(params.occupiedBeds) || 0)))
  const availableBeds = Math.max(0, totalBeds - occupiedBeds)
  const occupancyPct = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 1000) / 10 : 0

  const isClosed =
    params.verified === false ||
    totalBeds === 0 ||
    ['closed', 'unavailable', 'offline', 'unverified', 'damaged'].includes(normStatus)

  if (isClosed) {
    return {
      totalBeds,
      occupiedBeds,
      availableBeds: 0,
      occupancyPct: totalBeds === 0 ? 0 : occupancyPct,
      status: 'UNAVAILABLE',
      color: 'GREY',
      hex: '#64748b',
      dotClass: 'bg-slate-400',
      barClass: 'bg-slate-500',
      badgeVariant: 'secondary',
      label: 'Closed / Unverified',
    }
  }

  if (availableBeds === 0) {
    return {
      totalBeds,
      occupiedBeds,
      availableBeds: 0,
      occupancyPct: 100,
      status: 'FULL',
      color: 'RED',
      hex: '#ef4444',
      dotClass: 'bg-red-500',
      barClass: 'bg-red-500',
      badgeVariant: 'destructive',
      label: 'Full (0 Beds Available)',
    }
  }

  if (occupancyPct >= 75) {
    return {
      totalBeds,
      occupiedBeds,
      availableBeds,
      occupancyPct,
      status: 'NEARING_CAPACITY',
      color: 'YELLOW',
      hex: '#f59e0b',
      dotClass: 'bg-amber-400',
      barClass: 'bg-amber-400',
      badgeVariant: 'warning',
      label: 'Nearing Capacity',
    }
  }

  return {
    totalBeds,
    occupiedBeds,
    availableBeds,
    occupancyPct,
    status: 'AVAILABLE',
    color: 'GREEN',
    hex: '#10b981',
    dotClass: 'bg-emerald-500',
    barClass: 'bg-emerald-400',
    badgeVariant: 'success',
    label: 'Beds Available',
  }
}
