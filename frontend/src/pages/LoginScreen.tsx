import { useEffect, useState } from 'react'
import { AlertCircle, Info, KeyRound, Lock, Shield } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  fetchAuthStatus,
  fetchDemoAccounts,
  loginApi,
  type AuthUser,
  type DemoAccountMeta,
  type UserRole,
} from '@/lib/auth'

interface LoginScreenProps {
  onSignedIn: (token: string, user: AuthUser) => void
}

const ROLE_BADGE: Record<UserRole, 'destructive' | 'warning' | 'default' | 'secondary'> = {
  SUPER_ADMIN: 'destructive',
  STATE_AUTHORITY: 'warning',
  DISTRICT_AUTHORITY: 'default',
  FIELD_OFFICER: 'secondary',
}

const DEV_PASSWORD_HINT: Record<string, string> = {
  gujarat: 'State@123',
  maharashtra: 'State@123',
  goa: 'State@123',
  karnataka: 'State@123',
  kerala: 'State@123',
  tamilnadu: 'State@123',
  andhrapradesh: 'State@123',
  telangana: 'State@123',
  odisha: 'State@123',
  westbengal: 'State@123',
  mangaluru: 'District@123',
  puri: 'District@123',
  krishna: 'District@123',
  kachchh: 'District@123',
  field: 'Field@123',
}

export function LoginScreen({ onSignedIn }: LoginScreenProps) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [accountSearch, setAccountSearch] = useState('')
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountMeta[]>([])
  const [ceoStatus, setCeoStatus] = useState<{
    ceo_configured: boolean
    missing_env_vars: string[]
  } | null>(null)

  useEffect(() => {
    void fetchDemoAccounts()
      .then((res) => setDemoAccounts(res.accounts))
      .catch(() => {})
    void fetchAuthStatus()
      .then((res) => setCeoStatus(res))
      .catch(() => {})
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password) {
      setError('Please enter both username/email and password.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await loginApi(username, password)
      onSignedIn(res.access_token, res.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid username or password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#070d1a] text-slate-100 flex flex-col justify-center px-4 py-8">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        {/* Government Portal Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800/90 pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-cyan-500 text-slate-950 shadow-xl shadow-sky-500/20">
              <Shield className="h-7 w-7" strokeWidth={2.4} />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">CycloneGuard</h1>
              <p className="text-xs text-sky-400 font-medium">
                National · State · District Disaster Management Command Portal
              </p>
            </div>
          </div>
          <Badge variant="secondary" className="self-start sm:self-auto text-[11px] text-slate-300 border-slate-700">
            Authorized Accounts Only
          </Badge>
        </div>

        {/* Admin config hint ONLY when CEO env vars are missing (never leaks credentials) */}
        {ceoStatus && !ceoStatus.ceo_configured && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
            <span>
              <strong>Administrator Notice:</strong> Designated executive login is not yet configured in the backend environment
              (missing: <code className="font-mono">{ceoStatus.missing_env_vars.join(', ')}</code>).
              State, District, and Field demo accounts work normally.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Left Card: Sign In Only */}
          <Card className="lg:col-span-6 border-sky-500/35 shadow-2xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Lock className="h-4 w-4 text-sky-400" />
                Authorized Personnel Sign In
              </CardTitle>
              <CardDescription>
                Server-verified salted <code>scrypt</code> authentication with role-based geographic access control.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="cg-username" className="text-xs font-medium text-slate-300">
                    Username or Official Email
                  </label>
                  <Input
                    id="cg-username"
                    type="text"
                    autoComplete="username"
                    placeholder="Enter username or official email"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="cg-password" className="text-xs font-medium text-slate-300">
                    Password
                  </label>
                  <Input
                    id="cg-password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-500/45 bg-red-950/35 px-3 py-2 text-xs text-red-200">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
                    <span>{error}</span>
                  </div>
                )}

                <Button type="submit" className="w-full font-semibold" disabled={loading}>
                  <KeyRound className="h-4 w-4" />
                  {loading ? 'Verifying Credentials...' : 'Login to Command Center'}
                </Button>

                <div className="pt-2 border-t border-slate-800/80 text-center text-[11px] text-slate-400">
                  Executive access is restricted to the designated account. Accounts are provisioned by authorized administrators.
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Clearly Labelled Development Demo Credentials (Non-CEO Only) */}
          <Card className="lg:col-span-6">
            <CardHeader className="pb-3 space-y-2">
              <div>
                <CardTitle className="text-base">
                  Administrator Demo Accounts ({demoAccounts.filter((a) => a.role === 'STATE_AUTHORITY').length} · 28 States &amp; 8 UTs)
                </CardTitle>
                <CardDescription>
                  Click any State or Union Territory authority to pre-fill credentials. Privileged ADMIN account is never listed here.
                </CardDescription>
              </div>
              <Input
                placeholder="Search state, UT, district, or role (e.g. Assam, Ladakh, AP)..."
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
                className="h-8 text-xs"
              />
            </CardHeader>
            <CardContent className="space-y-2 max-h-[410px] overflow-y-auto pr-1">
              {demoAccounts
                .filter((acc) => acc.role === 'STATE_AUTHORITY')
                .filter((acc) => {
                  const q = accountSearch.trim().toLowerCase()
                  if (!q) return true
                  return (
                    acc.name.toLowerCase().includes(q) ||
                    acc.username.toLowerCase().includes(q) ||
                    acc.jurisdiction_label.toLowerCase().includes(q)
                  )
                })
                .map((acc) => {
                const pwHint = DEV_PASSWORD_HINT[acc.username] ?? 'State@123'
                const selected = username.trim().toLowerCase() === acc.username.toLowerCase()
                return (
                  <button
                    key={acc.username}
                    type="button"
                    onClick={() => {
                      setUsername(acc.username)
                      setPassword(pwHint)
                      setError(null)
                    }}
                    className={`w-full cursor-pointer rounded-lg border px-3.5 py-2.5 text-left transition-colors flex items-start justify-between gap-3 ${
                      selected
                        ? 'border-sky-500 bg-sky-500/15'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-900'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-white truncate">{acc.name}</div>
                      <div className="mt-0.5 text-[11px] font-mono text-slate-400 break-words">
                        <span className="text-sky-300">{acc.username}</span> /{' '}
                        <span className="text-amber-300">{pwHint || 'State@123'}</span>
                        <span className="text-slate-500"> · </span>
                        <span>{acc.jurisdiction_label}</span>
                      </div>
                    </div>
                    <Badge
                      variant={ROLE_BADGE[acc.role]}
                      className="shrink-0 whitespace-nowrap mt-0.5 text-[9px]"
                    >
                      {acc.role.replaceAll('_', ' ')}
                    </Badge>
                  </button>
                )
              })}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
