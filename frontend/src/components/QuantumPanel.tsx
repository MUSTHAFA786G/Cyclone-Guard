import { useState } from 'react'
import { Atom, CheckCircle2, Info, Loader2, Play, AlertCircle } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import type { QuantumResult } from '@/lib/types'

interface QuantumPanelProps {
  result: QuantumResult | null
  loading: boolean
  error: string | null
  backendOnline: boolean
  closedCount: number
  floodedCount: number
  onRun: (shots: number, layers: number) => void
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
  const [showCircuit, setShowCircuit] = useState(false)

  return (
    <div className="space-y-4">
      {/* Honesty Disclaimer Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-violet-500/35 bg-violet-950/25 p-3.5 text-xs text-violet-200">
        <Info className="h-4 w-4 shrink-0 text-violet-400 mt-0.5" />
        <div>
          <span className="font-semibold text-violet-100">Simulator Proof-of-Concept:</span>{' '}
          This module solves a compact <strong>4-qubit (16-state)</strong> QUBO evacuation subproblem
          for Mangaluru&apos;s top 4 coastal zones using <strong>Qiskit StatevectorSampler</strong> on your
          local CPU. It reflects your live closed/flooded roads ({closedCount} closed, {floodedCount} flooded),
          and compares honestly against exact classical enumeration — no quantum hardware or quantum speedup is claimed.
        </div>
      </div>

      {/* Runner controls */}
      <Card>
        <CardContent className="p-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Atom className="h-4 w-4 text-violet-400" />
              <h2 className="text-base font-semibold text-white">Qiskit QAOA Optimization Lab</h2>
              {result?.qiskit_version && (
                <Badge variant="quantum">Qiskit {result.qiskit_version}</Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Each qubit represents a priority coastal zone (0 = Primary Shelter, 1 = Alternate Inland Shelter),
              with quadratic capacity-overflow penalties encoded via Pauli-Z / ZZ Ising terms.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-1.5 text-xs text-slate-300">
              Depth (p)
              <select
                value={layers}
                onChange={(e) => setLayers(Number(e.target.value))}
                className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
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
                className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
              >
                <option value={256}>256</option>
                <option value={512}>512</option>
                <option value={1024}>1,024</option>
                <option value={2048}>2,048</option>
              </select>
            </label>
            <Button
              variant="quantum"
              onClick={() => onRun(shots, layers)}
              disabled={loading || !backendOnline}
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {loading ? 'Simulating...' : 'Run Qiskit Simulator'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {!backendOnline && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          FastAPI backend is currently offline. Start the backend server to execute live Qiskit simulations.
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
            <div className="text-sm font-medium text-slate-200">Ready to execute Qiskit QAOA demo</div>
            <p className="mt-1 text-xs text-slate-400">
              Click <strong>Run Qiskit Simulator</strong> above to optimize the 4-qubit Mangaluru coastal routing subproblem with COBYLA.
            </p>
          </CardContent>
        </Card>
      )}

      {result && result.qiskit_available && (
        <>
          {/* Headline Comparison KPIs */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <Card>
              <CardContent className="p-3.5">
                <div className="text-[11px] text-slate-400">Best Qiskit Sample</div>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-mono text-lg font-bold text-violet-300">
                    |{result.best_sampled?.bitstring}⟩
                  </span>
                  {result.optimal_match && (
                    <Badge variant="success">
                      <CheckCircle2 className="h-2.5 w-2.5" /> Exact Match
                    </Badge>
                  )}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Cost: <span className="font-mono text-slate-200">{result.best_sampled?.cost}</span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <div className="text-[11px] text-slate-400">Classical Exact Optimum</div>
                <div className="mt-1 font-mono text-lg font-bold text-emerald-300">
                  |{result.exact_optimal.bitstring}⟩
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Cost: <span className="font-mono text-slate-200">{result.exact_optimal.cost}</span> (16 states checked)
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <div className="text-[11px] text-slate-400">Optimal State Probability</div>
                <div className="mt-1 font-mono text-lg font-bold text-sky-300">
                  {((result.probability_of_optimal ?? 0) * 100).toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Uniform random baseline: <span className="font-mono">6.3%</span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <div className="text-[11px] text-slate-400">Circuit Metrics</div>
                <div className="mt-1 font-mono text-lg font-bold text-white">
                  Depth {result.circuit_depth}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {result.num_qubits} qubits · {result.runtime_ms} ms CPU runtime
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Probability Histogram */}
            <Card>
              <CardHeader>
                <CardTitle>Sampled Bitstring Distribution (Top 8)</CardTitle>
                <CardDescription>
                  {result.shots} shots sampled via {result.backend_name}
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
                <CardTitle>Qubit Encoding &amp; Selected Routes</CardTitle>
                <CardDescription>
                  Optimal bitstring <span className="font-mono text-emerald-300">|{result.exact_optimal.bitstring}⟩</span> mapped back to Mangaluru shelters.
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
                    γ = [{result.optimized_angles.gammas.join(', ')}] · β = [{result.optimized_angles.betas.join(', ')}]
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
