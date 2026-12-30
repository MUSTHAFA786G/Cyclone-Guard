import { useState } from 'react'
import { AlertCircle, Atom, CheckCircle2, Clock, Info, Loader2, Play, Sigma } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader, StatCard } from '@/components/ui/stat-card'
import type { QuantumResult } from '@/lib/types'

interface QuantumPanelProps {
  result: QuantumResult | null
  loading: boolean
  error: string | null
  backendOnline: boolean
  closedCount: number
  floodedCount: number
  onRun: (shots: number, layers: number, useLiveClosures: boolean) => void
}

export function QuantumPanel({
  result,
  loading,
  error,
  backendOnline,
  closedCount,
  floodedCount,
  onRun,
}: QuantumPanelProps) {
  const [shots, setShots] = useState(1024)
  const [layers, setLayers] = useState(2)
  const [useLiveClosures, setUseLiveClosures] = useState(false)
  const [showCircuit, setShowCircuit] = useState(false)

  return (
    <div className="space-y-4">
      <PageHeader
        title="Quantum Optimization Lab (Qiskit Simulator)"
        description="Standalone 4-qubit QUBO / QAOA experiment kept independent of the main OR-Tools evacuation solver."
        badge={
          <Badge variant="quantum">
            {result?.qiskit_version ? `Qiskit ${result.qiskit_version} · CPU Simulator` : 'Simulator Output Only'}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-300">
              Depth
              <select
                value={layers}
                onChange={(e) => setLayers(Number(e.target.value))}
                className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-200"
              >
                <option value={1}>p = 1</option>
                <option value={2}>p = 2</option>
                <option value={3}>p = 3</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-300">
              Shots
              <select
                value={shots}
                onChange={(e) => setShots(Number(e.target.value))}
                className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-200"
              >
                <option value={256}>256</option>
                <option value={512}>512</option>
                <option value={1024}>1,024</option>
                <option value={2048}>2,048</option>
              </select>
            </label>
            <Button
              variant="quantum"
              size="sm"
              onClick={() => onRun(shots, layers, useLiveClosures)}
              disabled={loading || !backendOnline}
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {loading ? 'Simulating...' : 'RUN QUANTUM OPTIMIZATION'}
            </Button>
          </div>
        }
      />

      {/* Honesty / Simulator Label Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-violet-500/35 bg-violet-950/25 p-3.5 text-xs text-violet-200">
        <Info className="h-4 w-4 shrink-0 text-violet-400 mt-0.5" />
        <div className="space-y-1">
          <div>
            <span className="font-semibold text-violet-100">Simulator-Generated Results (Not Real Quantum Hardware):</span>{' '}
            This experiment runs on <strong>Qiskit&apos;s classical CPU StatevectorSampler</strong> using <strong>4 qubits (16 states)</strong>.
            It is intentionally independent of your main evacuation plan, makes <strong>no claim of quantum advantage or speedup</strong>,
            and compares directly against exact classical brute-force enumeration.
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-violet-300 pt-0.5">
            <input
              type="checkbox"
              checked={useLiveClosures}
              onChange={(e) => setUseLiveClosures(e.target.checked)}
              className="accent-violet-500 cursor-pointer"
            />
            Optional: Mirror live map closures into this experiment ({closedCount} closed, {floodedCount} flooded)
          </label>
        </div>
      </div>

      {/* Problem Formulation: Objective, Variables & Constraints */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <Sigma className="h-4 w-4 text-violet-400" />
              Optimization Objective (QUBO / Ising Formulation)
            </CardTitle>
            <CardDescription>Minimize demand-weighted travel &amp; flood risk plus shelter-crowding penalty.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 font-mono text-[11px] text-sky-300 overflow-x-auto">
              min&#8339;  C(x) = &Sigma;<sub>i=0..3</sub> (d<sub>i</sub> / 1000) &middot; [c<sub>i,0</sub>(1 &minus; x<sub>i</sub>) + c<sub>i,1</sub> x<sub>i</sub>] + &lambda; &middot; &Sigma;<sub>s</sub> max(0, load<sub>s</sub>(x) &minus; cap<sub>s</sub>)<sup>1.35</sup>
            </div>
            <p className="text-[11px] text-slate-400">
              The 16-state diagonal cost vector is transformed via the <strong>Walsh–Hadamard transform</strong> into exact
              1-qubit Pauli-Z (<code>Rz</code>) and multi-qubit parity (<code>Rzz</code> / <code>CNOT-Rz-CNOT</code>) terms,
              parameterized across <em>p</em> QAOA layers and tuned classically using <strong>COBYLA</strong>.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Variables &amp; Constraints</CardTitle>
            <CardDescription>Binary decision encoding across 4 coastal zones.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5 text-[11px] text-slate-300">
            <div className="flex justify-between border-b border-slate-800/80 pb-1">
              <span className="text-slate-400">Variables</span>
              <span className="font-mono text-violet-300">x&#8320;, x&#8321;, x&#8322;, x&#8323; &isin; {'{0, 1}'}</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/80 pb-1">
              <span className="text-slate-400">Search space</span>
              <span className="font-mono">2&#8308; = 16 bitstrings</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/80 pb-1">
              <span className="text-slate-400">Choice encoding</span>
              <span className="font-mono">0 = Primary, 1 = Alt.</span>
            </div>
            <div className="flex justify-between border-b border-slate-800/80 pb-1">
              <span className="text-slate-400">Capacity penalty</span>
              <span className="font-mono text-amber-300">&lambda; = 0.045 / excess</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Blocked route cost</span>
              <span className="font-mono text-red-300">95.0 penalty</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {!backendOnline && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          FastAPI backend is offline. Start the backend server to execute live Qiskit simulations.
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {!result && !loading && backendOnline && (
        <Card>
          <CardContent className="p-10 text-center">
            <Atom className="mx-auto h-10 w-10 text-violet-400/70 mb-2" />
            <div className="text-sm font-medium text-slate-200">Standalone Qiskit Experiment Ready</div>
            <p className="mt-1 text-xs text-slate-400">
              Click <strong>Run QAOA Experiment</strong> above to sample the 4-qubit QUBO circuit on the local CPU simulator.
            </p>
          </CardContent>
        </Card>
      )}

      {result && result.qiskit_available && (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="Qiskit Simulator Best"
              value={`|${result.best_sampled?.bitstring}⟩`}
              sub={`Cost ${result.best_sampled?.cost} · ${result.optimal_match ? 'Matches exact!' : 'Near-optimal'}`}
              icon={<Atom className="h-4 w-4" />}
              accent="violet"
            />
            <StatCard
              label="Classical Exact Optimum"
              value={`|${result.exact_optimal.bitstring}⟩`}
              sub={`Cost ${result.exact_optimal.cost} (16 states enumerated)`}
              icon={<CheckCircle2 className="h-4 w-4" />}
              accent="emerald"
            />
            <StatCard
              label="Optimal Sample Rate"
              value={`${((result.probability_of_optimal ?? 0) * 100).toFixed(1)}%`}
              sub={`Random baseline: 6.3% · ratio ${result.normalized_approx_ratio}`}
              icon={<Atom className="h-4 w-4" />}
              accent="cyan"
            />
            <StatCard
              label="CPU Execution Time"
              value={`${result.runtime_ms} ms`}
              sub={`Depth ${result.circuit_depth} · ${result.shots} shots`}
              icon={<Clock className="h-4 w-4" />}
              accent="amber"
            />
          </div>

          {/* Classical vs Quantum Simulator Comparison Table */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Simulator vs. Classical Baseline Comparison</CardTitle>
                <Badge variant="quantum">Simulator-Generated Result</Badge>
              </div>
              <CardDescription>{result.backend_name} · {result.algorithm}</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-y border-slate-800 bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-2 text-left">Method</th>
                      <th className="px-3 py-2 text-left">Best Bitstring</th>
                      <th className="px-3 py-2 text-right">Objective Cost</th>
                      <th className="px-3 py-2 text-right">Optimal Match</th>
                      <th className="px-4 py-2 text-right">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-violet-300">Qiskit QAOA (StatevectorSampler)</td>
                      <td className="px-3 py-2.5 font-mono text-white">|{result.best_sampled?.bitstring}⟩</td>
                      <td className="px-3 py-2.5 text-right font-mono text-white">{result.best_sampled?.cost}</td>
                      <td className="px-3 py-2.5 text-right">
                        <Badge variant={result.optimal_match ? 'success' : 'warning'}>
                          {result.optimal_match ? 'Exact Match' : 'Sub-optimal'}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-400">Most freq: |{result.most_frequent?.bitstring}⟩ ({((result.most_frequent?.probability ?? 0) * 100).toFixed(1)}%)</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-emerald-300">Classical Exact Enumeration</td>
                      <td className="px-3 py-2.5 font-mono text-white">|{result.exact_optimal.bitstring}⟩</td>
                      <td className="px-3 py-2.5 text-right font-mono text-emerald-300">{result.exact_optimal.cost}</td>
                      <td className="px-3 py-2.5 text-right"><Badge variant="success">Reference</Badge></td>
                      <td className="px-4 py-2.5 text-right text-slate-400">Checks all 16 states deterministically</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Probability Histogram */}
            <Card>
              <CardHeader>
                <CardTitle>Sampled Bitstring Distribution (Top 8)</CardTitle>
                <CardDescription>
                  {result.shots} simulator shots · Optimized via COBYLA
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="h-[230px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={(result.top_states ?? []).map((st) => ({
                        state: `|${st.bitstring}⟩`,
                        pct: Number((st.probability * 100).toFixed(1)),
                        cost: st.cost,
                        isOptimal: st.is_optimal,
                      }))}
                      margin={{ top: 6, right: 8, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                      <XAxis dataKey="state" tick={{ fill: '#cbd5e1', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} unit="%" />
                      <Tooltip
                        contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f1f5f9' }}
                        formatter={(val) => [`${val ?? 0}%`, 'Sample Probability']}
                      />
                      <Bar dataKey="pct" radius={[4, 4, 0, 0]}>
                        {(result.top_states ?? []).map((st) => (
                          <Cell key={st.bitstring} fill={st.is_optimal ? '#10b981' : '#8b5cf6'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex items-center gap-3 text-[10px] text-slate-400">
                  <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Classical exact optimum</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-violet-500" /> Other QAOA sampled states</span>
                </div>
              </CardContent>
            </Card>

            {/* Qubit Encoding & Best Solution */}
            <Card>
              <CardHeader>
                <CardTitle>Qubit Variable Mapping &amp; Solution</CardTitle>
                <CardDescription>
                  Best sample <span className="font-mono text-emerald-300">|{result.best_sampled?.bitstring}⟩</span> decoded into shelter assignments.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {result.subproblem_options.map((opt, idx) => {
                  const chosenBit = Number(result.best_sampled?.bitstring[idx] ?? result.exact_optimal.bitstring[idx])
                  return (
                    <div
                      key={opt.village_id}
                      className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-semibold text-slate-100">
                          <span className="font-mono text-violet-400 mr-1.5">q{idx}</span>
                          {opt.village_name}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{opt.demand} evacuees</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <div
                          className={`rounded border px-2 py-1 ${
                            chosenBit === 0
                              ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                              : 'border-slate-800 bg-slate-900/50 text-slate-400'
                          }`}
                        >
                          <div className="font-mono text-[10px]">|0⟩ {opt.opt_0.reachable ? `cost ${opt.opt_0.cost}` : 'blocked'}</div>
                          <div className="truncate font-medium">{opt.opt_0.shelter_name}</div>
                        </div>
                        <div
                          className={`rounded border px-2 py-1 ${
                            chosenBit === 1
                              ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                              : 'border-slate-800 bg-slate-900/50 text-slate-400'
                          }`}
                        >
                          <div className="font-mono text-[10px]">|1⟩ {opt.opt_1.reachable ? `cost ${opt.opt_1.cost}` : 'blocked'}</div>
                          <div className="truncate font-medium">{opt.opt_1.shelter_name}</div>
                        </div>
                      </div>
                    </div>
                  )
                })}
                {result.optimized_angles && (
                  <div className="pt-1 text-[10px] font-mono text-slate-400">
                    &gamma; = [{result.optimized_angles.gammas.join(', ')}] &middot; &beta; = [{result.optimized_angles.betas.join(', ')}]
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Expandable Circuit Diagram */}
          {result.circuit_ascii && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Parameterized QAOA Quantum Circuit</CardTitle>
                  <CardDescription>{result.algorithm}</CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => setShowCircuit((v) => !v)}>
                  {showCircuit ? 'Hide Circuit' : 'Inspect Circuit'}
                </Button>
              </CardHeader>
              {showCircuit && (
                <CardContent>
                  <pre className="max-h-72 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[10px] leading-tight text-sky-300">
                    {result.circuit_ascii}
                  </pre>
                </CardContent>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  )
}
