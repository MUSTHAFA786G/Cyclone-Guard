"""Small, honest Qiskit StatevectorSampler QAOA demonstration for CycloneGuard.

Formulates a 4-qubit binary evacuation assignment subproblem across 4 priority
coastal zones in Mangaluru (each chooses Primary Shelter [bit=0] vs Alternate
Inland Shelter [bit=1]), penalizing shelter crowding and flooded/closed roads.

Runs locally on Qiskit's CPU StatevectorSampler — NO claim of quantum hardware
execution or quantum speedup/advantage over classical solvers.
"""

from __future__ import annotations

import importlib.metadata
import importlib.util
import time
from typing import Any

import networkx as nx
import numpy as np

# Lightweight availability check — avoids eagerly loading Qiskit/SciPy into RAM at startup
# (important for Render Free 512 MB memory limit & fast cold boots).
QISKIT_AVAILABLE = importlib.util.find_spec("qiskit") is not None
if QISKIT_AVAILABLE:
    try:
        QISKIT_VERSION = importlib.metadata.version("qiskit")
    except Exception:
        QISKIT_VERSION = "installed"
else:
    QISKIT_VERSION = "unavailable"

from data import SHELTERS, VILLAGES
from optimizer import build_road_graph

# 4 critical Mangaluru coastal villages mapped to 2 candidate shelters each
# Bit = 0 -> primary shelter, Bit = 1 -> alternate shelter
SUBPROBLEM_CONFIG = [
    {
        "village_id": "v-bengre",
        "opt_0": "s-kadri",
        "opt_1": "s-bondel",
    },
    {
        "village_id": "v-tannirbhavi",
        "opt_0": "s-kavoor",
        "opt_1": "s-bondel",
    },
    {
        "village_id": "v-ullal",
        "opt_0": "s-kankanady",
        "opt_1": "s-deralakatte",
    },
    {
        "village_id": "v-panambur",
        "opt_0": "s-kavoor",
        "opt_1": "s-nitk",
    },
]


def _path_cost(g: nx.Graph, u: str, v: str) -> tuple[float, bool]:
    try:
        p = nx.dijkstra_path(g, u, v, weight="weight")
        w = sum(g[p[i]][p[i + 1]]["weight"] for i in range(len(p) - 1))
        return round(w, 2), True
    except nx.NetworkXNoPath:
        return 95.0, False


def _evaluate_bitstring(
    bits: str,
    options: list[dict[str, Any]],
    shelter_caps: dict[str, int],
    overflow_penalty: float = 0.045,
) -> tuple[float, list[dict[str, Any]], dict[str, int]]:
    """Compute QUBO objective energy for a 4-bit assignment (leftmost = qubit 0)."""
    total_cost = 0.0
    load: dict[str, int] = {}
    choices: list[dict[str, Any]] = []

    for i, opt in enumerate(options):
        b = int(bits[i])
        chosen = opt["opt_1"] if b == 1 else opt["opt_0"]
        demand = opt["demand"]
        load[chosen["shelter_id"]] = load.get(chosen["shelter_id"], 0) + demand
        # Scaled travel+risk cost weighted by demand (hundreds of people)
        total_cost += (demand / 1000.0) * chosen["cost"]
        choices.append(
            {
                "village_id": opt["village_id"],
                "village_name": opt["village_name"],
                "bit": b,
                "shelter_id": chosen["shelter_id"],
                "shelter_name": chosen["shelter_name"],
                "travel_cost": chosen["cost"],
                "reachable": chosen["reachable"],
            }
        )

    # Quadratic crowding penalty when a shelter exceeds available capacity
    for sid, used in load.items():
        cap = shelter_caps.get(sid, 1000)
        if used > cap:
            excess = used - cap
            total_cost += overflow_penalty * (excess ** 1.35)

    return round(total_cost, 3), choices, load


def _build_qaoa_circuit(
    costs: list[float],
    p_layers: int = 2,
) -> tuple[Any, list[Any], list[Any]]:
    """Construct a diagonal-cost QAOA ansatz circuit for 2^n statevector costs."""
    from qiskit import QuantumCircuit
    from qiskit.circuit import Parameter

    n = int(np.log2(len(costs)))
    arr = np.array(costs, dtype=float)
    span = max(float(arr.max() - arr.min()), 1e-6)
    norm = (arr - arr.min()) / span

    # Convert diagonal cost function into Pauli-Z (1-qubit) and ZZ (2-qubit) terms
    # Walsh-Hadamard transform of diagonal costs gives exact Ising coefficients
    coeffs = np.copy(norm)
    for bit in range(n):
        step = 1 << bit
        for i in range(0, len(coeffs), 2 * step):
            for j in range(step):
                a = coeffs[i + j]
                b = coeffs[i + j + step]
                coeffs[i + j] = (a + b) / 2.0
                coeffs[i + j + step] = (a - b) / 2.0

    qc = QuantumCircuit(n)
    qc.h(range(n))

    gammas = [Parameter(f"γ{l}") for l in range(p_layers)]
    betas = [Parameter(f"β{l}") for l in range(p_layers)]

    for l in range(p_layers):
        # Cost unitary exp(-i * gamma * H_C)
        for mask in range(1, len(coeffs)):
            c = float(coeffs[mask])
            if abs(c) < 1e-5:
                continue
            active = [q for q in range(n) if (mask >> q) & 1]
            # Notice bitstring ordering: MSB = qubit 0 in our cost table
            qubits = [n - 1 - q for q in active]
            if len(qubits) == 1:
                qc.rz(2.0 * gammas[l] * c, qubits[0])
            elif len(qubits) == 2:
                qc.rzz(2.0 * gammas[l] * c, qubits[0], qubits[1])
            else:
                # Multi-qubit parity gadget for exact small-N QUBO term
                for k in range(len(qubits) - 1):
                    qc.cx(qubits[k], qubits[-1])
                qc.rz(2.0 * gammas[l] * c, qubits[-1])
                for k in range(len(qubits) - 2, -1, -1):
                    qc.cx(qubits[k], qubits[-1])

        # Mixer unitary exp(-i * beta * sum X_i)
        qc.rx(2.0 * betas[l], range(n))

    qc.measure_all()
    return qc, gammas, betas


def run_quantum_demo(
    closed_road_ids: list[str] | None = None,
    flooded_road_ids: list[str] | None = None,
    shots: int = 1024,
    layers: int = 2,
) -> dict[str, Any]:
    """Execute a small local Qiskit StatevectorSampler QAOA optimization demo."""
    t0 = time.perf_counter()
    closed_set = set(closed_road_ids or [])
    flooded_set = set(flooded_road_ids or [])
    g = build_road_graph(closed_set, flooded_set, risk_weight=1.0)

    village_map = {v["id"]: v for v in VILLAGES}
    shelter_map = {s["id"]: s for s in SHELTERS}
    shelter_caps = {s["id"]: max(0, s["capacity"] - s["current_occupancy"]) for s in SHELTERS}

    options: list[dict[str, Any]] = []
    for cfg in SUBPROBLEM_CONFIG:
        v = village_map[cfg["village_id"]]
        s0 = shelter_map[cfg["opt_0"]]
        s1 = shelter_map[cfg["opt_1"]]
        c0, r0 = _path_cost(g, v["id"], s0["id"])
        c1, r1 = _path_cost(g, v["id"], s1["id"])
        options.append(
            {
                "village_id": v["id"],
                "village_name": v["name"],
                "demand": v["evac_target"],
                "opt_0": {"shelter_id": s0["id"], "shelter_name": s0["name"], "cost": c0, "reachable": r0},
                "opt_1": {"shelter_id": s1["id"], "shelter_name": s1["name"], "cost": c1, "reachable": r1},
            }
        )

    n = len(options)
    all_states: list[dict[str, Any]] = []
    costs_table: list[float] = []
    for idx in range(1 << n):
        bits = format(idx, f"0{n}b")
        cost, choices, load = _evaluate_bitstring(bits, options, shelter_caps)
        costs_table.append(cost)
        all_states.append({"bitstring": bits, "cost": cost, "choices": choices, "load": load})

    sorted_exact = sorted(all_states, key=lambda x: x["cost"])
    exact_best = sorted_exact[0]
    exact_worst = sorted_exact[-1]
    cost_by_bits = {s["bitstring"]: s for s in all_states}

    if not QISKIT_AVAILABLE:
        return {
            "qiskit_available": False,
            "qiskit_version": QISKIT_VERSION,
            "error": "Qiskit is not installed in the backend Python environment.",
            "exact_optimal": exact_best,
            "subproblem_options": options,
        }

    from qiskit.primitives import StatevectorSampler
    from scipy.optimize import minimize

    p_layers = max(1, min(3, int(layers)))
    shot_count = max(128, min(4096, int(shots)))
    qc, gammas, betas = _build_qaoa_circuit(costs_table, p_layers=p_layers)
    sampler = StatevectorSampler()

    def objective(theta: np.ndarray) -> float:
        res = sampler.run([(qc, theta)], shots=256).result()
        counts = res[0].data.meas.get_counts()
        tot = sum(counts.values())
        exp_cost = 0.0
        for raw_bits, cnt in counts.items():
            # Qiskit returns little-endian measurement strings; reverse to match qubit-0-left
            bits = raw_bits[::-1]
            exp_cost += (cnt / tot) * cost_by_bits[bits]["cost"]
        return exp_cost

    # Quick multi-start COBYLA optimization (keeps response under ~1 second)
    rng = np.random.default_rng(42)
    best_theta = None
    best_val = float("inf")
    init_candidates = [
        np.concatenate([np.linspace(0.6, 1.4, p_layers), np.linspace(0.7, 0.3, p_layers)]),
        rng.uniform(0.2, 1.8, size=2 * p_layers),
    ]
    for init in init_candidates:
        opt_res = minimize(objective, init, method="COBYLA", options={"maxiter": 32})
        if opt_res.fun < best_val:
            best_val = float(opt_res.fun)
            best_theta = opt_res.x

    # Final high-shot sampling run on optimized circuit
    final_res = sampler.run([(qc, best_theta)], shots=shot_count).result()
    raw_counts = final_res[0].data.meas.get_counts()

    distribution = []
    for raw_bits, cnt in raw_counts.items():
        bits = raw_bits[::-1]
        entry = cost_by_bits[bits]
        distribution.append(
            {
                "bitstring": bits,
                "counts": int(cnt),
                "probability": round(cnt / shot_count, 4),
                "cost": entry["cost"],
                "is_optimal": bits == exact_best["bitstring"],
                "choices": entry["choices"],
            }
        )

    distribution.sort(key=lambda x: (-x["counts"], x["cost"]))
    most_frequent = distribution[0]
    best_sampled = min(distribution, key=lambda x: x["cost"])
    optimal_prob = next(
        (d["probability"] for d in distribution if d["bitstring"] == exact_best["bitstring"]),
        0.0,
    )
    span = max(exact_worst["cost"] - exact_best["cost"], 1e-6)
    approx_ratio = round(1.0 - (best_sampled["cost"] - exact_best["cost"]) / span, 4)

    runtime_ms = round((time.perf_counter() - t0) * 1000, 1)
    try:
        circuit_ascii = str(qc.decompose().draw(output="text", fold=90))
    except Exception:
        circuit_ascii = str(qc.draw(output="text", fold=90))

    return {
        "qiskit_available": True,
        "qiskit_version": QISKIT_VERSION,
        "backend_name": "Qiskit StatevectorSampler (Local CPU Simulator)",
        "algorithm": f"QAOA (p={p_layers} layers, COBYLA optimizer)",
        "num_qubits": n,
        "search_space_size": 1 << n,
        "shots": shot_count,
        "circuit_depth": qc.depth(),
        "gate_counts": {str(k): int(v) for k, v in qc.count_ops().items()},
        "optimized_angles": {
            "gammas": [round(float(x), 3) for x in best_theta[:p_layers]],
            "betas": [round(float(x), 3) for x in best_theta[p_layers:]],
        },
        "exact_optimal": {
            "bitstring": exact_best["bitstring"],
            "cost": exact_best["cost"],
            "choices": exact_best["choices"],
        },
        "best_sampled": {
            "bitstring": best_sampled["bitstring"],
            "cost": best_sampled["cost"],
            "counts": best_sampled["counts"],
            "probability": best_sampled["probability"],
            "choices": best_sampled["choices"],
        },
        "most_frequent": {
            "bitstring": most_frequent["bitstring"],
            "cost": most_frequent["cost"],
            "counts": most_frequent["counts"],
            "probability": most_frequent["probability"],
        },
        "optimal_match": best_sampled["bitstring"] == exact_best["bitstring"],
        "probability_of_optimal": optimal_prob,
        "normalized_approx_ratio": approx_ratio,
        "subproblem_options": options,
        "top_states": distribution[:8],
        "circuit_ascii": circuit_ascii[:1800],
        "closed_road_ids": sorted(closed_set),
        "runtime_ms": runtime_ms,
        "honesty_note": (
            "Executed on Qiskit's classical CPU statevector simulator (4 qubits, 16 states) as an "
            "educational hybrid-optimization proof of concept. No quantum hardware was used and no "
            "quantum speedup over OR-Tools / classical enumeration is claimed."
        ),
    }
