import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, Globe2, HelpCircle, ShieldAlert, X, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { fetchScopedDistrictsApi, type AuthUser, type ScopedDistrictItem } from '@/lib/auth'
import {
  createInterStateRequest,
  listInterStateRequests,
  reviewInterStateRequest,
  type InterStateRequestRecord,
} from '@/lib/interstate'
import { formatNumber } from '@/lib/utils'

const ALL_STATES = [
  'Gujarat',
  'Maharashtra',
  'Goa',
  'Karnataka',
  'Kerala',
  'Tamil Nadu',
  'Andhra Pradesh',
  'Telangana',
  'Odisha',
  'West Bengal',
]

const STATUS_BADGE: Record<InterStateRequestRecord['status'], 'warning' | 'success' | 'destructive' | 'secondary'> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'destructive',
  MORE_INFO_REQUIRED: 'secondary',
}

interface InterStateAccessPanelProps {
  token: string
  user: AuthUser
  activeScenarioId: string
  defaultSettlement?: string
  defaultEvacuees?: number
  syncSignal?: number
  onDataMutated?: () => void
}

export function InterStateAccessPanel({
  token,
  user,
  activeScenarioId,
  defaultSettlement = '',
  defaultEvacuees = 500,
  syncSignal = 0,
  onDataMutated,
}: InterStateAccessPanelProps) {
  const [requests, setRequests] = useState<InterStateRequestRecord[]>([])
  const [showModal, setShowModal] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Request form fields (strictly scoped to user's state & district)
  const [reqState, setReqState] = useState(user.state ?? 'Andhra Pradesh')
  const [reqDist, setReqDist] = useState(user.district ?? '')
  const [stateDistricts, setStateDistricts] = useState<ScopedDistrictItem[]>([])
  const [settlement, setSettlement] = useState(defaultSettlement)
  const [evacuees, setEvacuees] = useState(String(defaultEvacuees))
  const [reason, setReason] = useState('Local shelter capacity exceeded')
  const [destState, setDestState] = useState(user.state === 'Telangana' ? 'Andhra Pradesh' : 'Telangana')
  const [destDist, setDestDist] = useState('')
  const [urgency, setUrgency] = useState<'CRITICAL' | 'HIGH' | 'MODERATE'>('HIGH')
  const [notes, setNotes] = useState('')

  const load = useCallback(async () => {
    try {
      const [res, distRes] = await Promise.all([
        listInterStateRequests(token),
        fetchScopedDistrictsApi(token),
      ])
      setRequests(res.requests)
      setStateDistricts(distRes.districts)
      if (user.role === 'STATE_AUTHORITY' && distRes.districts.length > 0) {
        setReqDist((prev) =>
          distRes.districts.some((d) => d.district.toLowerCase() === prev.toLowerCase())
            ? prev
            : distRes.districts[0].district,
        )
      }
    } catch {
      // ignore transient error
    }
  }, [token, user.role])

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0)
    return () => window.clearTimeout(t)
  }, [load, syncSignal])

  const canSubmit = user.role !== 'FIELD_OFFICER'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    setMsg(null)
    try {
      const res = await createInterStateRequest(token, {
        requesting_state: user.role === 'SUPER_ADMIN' ? reqState : (user.state ?? reqState),
        requesting_district: user.role === 'DISTRICT_AUTHORITY' ? (user.district ?? reqDist) : reqDist,
        settlement_name: settlement.trim(),
        estimated_evacuees: Math.max(1, Number(evacuees) || 1),
        reason: reason.trim(),
        preferred_dest_state: destState,
        preferred_dest_district: destDist.trim(),
        urgency_level: urgency,
        notes: notes.trim(),
      })
      setMsg(`Request ${res.request.id} sent to ADMIN for approval. It will appear to authority accounts only after ADMIN approves it.`)
      setShowModal(false)
      setSettlement('')
      setNotes('')
      await load()
      onDataMutated?.()
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Unable to submit request')
    } finally {
      setBusy(false)
    }
  }

  const handleReview = async (
    req: InterStateRequestRecord,
    decision: 'APPROVED' | 'REJECTED' | 'MORE_INFO_REQUIRED',
  ) => {
    setBusy(true)
    setErr(null)
    setMsg(null)
    try {
      const res = await reviewInterStateRequest(token, req.id, {
        decision,
        review_note:
          decision === 'APPROVED'
            ? 'Approved destination intake shelters via authorized review.'
            : decision === 'MORE_INFO_REQUIRED'
              ? 'Please provide updated transport ETA and medical requirements.'
              : 'Insufficient cross-border capacity at requested destination.',
        scenario_id: activeScenarioId,
      })
      setMsg(`Request ${res.request.id} marked ${res.request.status} (audit logged).`)
      await load()
      onDataMutated?.()
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Review failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="border-amber-500/30">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-amber-400" />
              Inter-State Evacuation Access Requests ({requests.length})
            </CardTitle>
            <CardDescription>
              {user.role === 'SUPER_ADMIN'
                ? 'ADMIN view: review all pending, approved, and rejected inter-state evacuation requests. Authorities only see requests after you approve them.'
                : 'Showing ADMIN-approved inter-state evacuation authorizations for your jurisdiction only. New requests go exclusively to ADMIN until approved.'}
            </CardDescription>
          </div>
          {canSubmit && (
            <Button size="sm" variant="default" onClick={() => setShowModal(true)}>
              <ShieldAlert className="h-3.5 w-3.5" /> Request Inter-State Evacuation Access
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-2 text-xs">
        {msg && (
          <div className="rounded border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1.5 text-emerald-200">
            {msg}
          </div>
        )}
        {err && (
          <div className="rounded border border-red-500/40 bg-red-950/30 px-2.5 py-1.5 text-red-200">
            {err}
          </div>
        )}
        {requests.length === 0 ? (
          <p className="text-[11px] text-slate-400 py-2">
            {user.role === 'SUPER_ADMIN'
              ? 'No inter-state access requests submitted yet.'
              : 'No Admin-approved inter-state evacuation requests for your jurisdiction yet.'}
          </p>
        ) : (
          <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
            {requests.map((r) => {
              const canReview = user.role === 'SUPER_ADMIN'
              return (
                <div key={r.id} className="rounded-lg border border-slate-800 bg-slate-950/65 p-2.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {r.requesting_district} ({r.requesting_state}) → {r.preferred_dest_district || 'Any'} ({r.preferred_dest_state})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary" className="text-[9px]">{r.urgency_level}</Badge>
                      <Badge variant={STATUS_BADGE[r.status]} className="text-[9px]">{r.status}</Badge>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-300">
                    Settlement: <strong>{r.settlement_name}</strong> · <strong>{formatNumber(r.estimated_evacuees)}</strong> evacuees · {r.reason}
                  </div>
                  {r.review_note && (
                    <div className="text-[10px] text-slate-400 italic">Review note: {r.review_note}</div>
                  )}
                  {r.status === 'PENDING' && canReview && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <Button size="sm" variant="outline" className="h-6 text-[10px]" disabled={busy} onClick={() => void handleReview(r, 'APPROVED')}>
                        <CheckCircle2 className="h-3 w-3 text-emerald-400" /> Approve
                      </Button>
                      <Button size="sm" variant="outline" className="h-6 text-[10px]" disabled={busy} onClick={() => void handleReview(r, 'MORE_INFO_REQUIRED')}>
                        <HelpCircle className="h-3 w-3 text-amber-400" /> More Info
                      </Button>
                      <Button size="sm" variant="outline" className="h-6 text-[10px]" disabled={busy} onClick={() => void handleReview(r, 'REJECTED')}>
                        <XCircle className="h-3 w-3 text-red-400" /> Reject
                      </Button>
                    </div>
                  )}
                  {r.status === 'APPROVED' && r.approved_destinations.length > 0 && (
                    <div className="mt-1 rounded border border-emerald-500/35 bg-emerald-950/20 p-2 space-y-1">
                      <div className="text-[10px] font-semibold text-emerald-300">
                        Authorized External Destination Shelters ({r.approved_destinations.length})
                      </div>
                      {r.approved_destinations.map((d) => (
                        <div key={d.shelter_id} className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-200">
                          <span>{d.shelter_name} ({d.district}, {d.state})</span>
                          <span className="font-mono text-emerald-300">
                            {formatNumber(d.available_beds)} beds avail · {d.distance_km} km / {d.travel_min}m · Food {formatNumber(d.food_required_3d)} · Water {formatNumber(d.water_required_3d)}L
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </CardContent>

      {showModal &&
        createPortal(
          <div className="fixed inset-0 z-[2000] flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-xs">
            <Card className="my-auto w-full max-w-lg max-h-[90vh] overflow-y-auto border-amber-500/45 shadow-2xl">
            <CardHeader className="pb-2 flex flex-row items-start justify-between space-y-0">
              <div>
                <CardTitle className="text-base">Request Inter-State Evacuation Access</CardTitle>
                <CardDescription>
                  Requests are audited and routed exclusively to ADMIN. No cross-border transfer occurs without ADMIN approval.
                </CardDescription>
              </div>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setShowModal(false)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Requesting State</label>
                  <select
                    value={user.role === 'SUPER_ADMIN' ? reqState : (user.state ?? reqState)}
                    disabled={user.role !== 'SUPER_ADMIN'}
                    onChange={(e) => setReqState(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100 disabled:opacity-70"
                  >
                    {ALL_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Requesting District</label>
                  {user.role === 'STATE_AUTHORITY' && stateDistricts.length > 0 ? (
                    <select
                      required
                      value={reqDist}
                      onChange={(e) => setReqDist(e.target.value)}
                      className="w-full h-9 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                    >
                      {stateDistricts.map((d) => (
                        <option key={d.id} value={d.district}>
                          {d.district}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      required
                      value={user.role === 'DISTRICT_AUTHORITY' ? (user.district ?? reqDist) : reqDist}
                      disabled={user.role === 'DISTRICT_AUTHORITY'}
                      onChange={(e) => setReqDist(e.target.value)}
                    />
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Affected Settlement / Village</label>
                  <Input required value={settlement} onChange={(e) => setSettlement(e.target.value)} placeholder="e.g., Machilipatnam" />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Estimated Evacuees</label>
                  <Input required type="number" min={1} value={evacuees} onChange={(e) => setEvacuees(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Preferred Destination State</label>
                  <select
                    value={destState}
                    onChange={(e) => setDestState(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                  >
                    {ALL_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Preferred Destination District</label>
                  <Input value={destDist} onChange={(e) => setDestDist(e.target.value)} placeholder="Optional district" />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Urgency Level</label>
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as 'CRITICAL' | 'HIGH' | 'MODERATE')}
                    className="w-full h-9 rounded-md border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100"
                  >
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MODERATE">MODERATE</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-300">Reason</label>
                  <Input required value={reason} onChange={(e) => setReason(e.target.value)} />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] text-slate-300">Additional Explanation</label>
                  <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Road closures, vulnerable count, medical needs..." />
                </div>
                <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowModal(false)}>Cancel</Button>
                  <Button type="submit" size="sm" disabled={busy}>
                    {busy ? 'Submitting...' : 'Submit Access Request'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>,
          document.body,
        )}
    </Card>
  )
}
