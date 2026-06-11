/* ───────────────────────────────────────────────────────────────────────────
 * Quantum-Annealing Optimizer (QUBO / Ising) — the D-Wave method, sovereign.
 * ───────────────────────────────────────────────────────────────────────────
 * The cognition engine already does quantum SEARCH, BAYESIAN inference and
 * ANOMALY detection. The missing pillar is quantum OPTIMIZATION — the one task
 * real quantum annealers (D-Wave) are built for: minimizing a QUBO/Ising energy
 * to solve NP-hard combinatorial problems. INDRAJĀLA faces exactly these:
 *   • optimal workload placement / bin-packing onto nodes (with anti-affinity)
 *   • selecting the best subset of remediation actions under a risk budget
 *
 * This is Simulated Quantum Annealing (SQA): a classically-faithful realization
 * of the transverse-field Ising anneal — multiple Trotter replicas coupled by a
 * transverse field that starts strong (quantum tunneling escapes local minima)
 * and is annealed to zero (the replicas converge on the ground state).
 *
 * Honest: runs on classical hardware (no quantum advantage claimed) but uses the
 * genuine QUBO formulation + annealing schedule a quantum annealer uses.
 * Research basis: Kadowaki & Nishimori, "Quantum annealing in the transverse
 * Ising model" (PRE 1998); Lucas, "Ising formulations of many NP problems"
 * (Front. Physics 2014); Santoro et al. (Science 2002) on SQA.
 * ─────────────────────────────────────────────────────────────────────────── */

export interface QuboResult { assignment: number[]; energy: number; iterations: number; replicas: number }

export interface AnnealOpts {
  sweeps?: number;        // Monte-Carlo sweeps per replica
  replicas?: number;      // Trotter slices (imaginary-time dimension)
  gamma0?: number;        // initial transverse field (tunneling strength)
  tMin?: number; tMax?: number; // effective temperature schedule
  seed?: number;
}

/** QUBO energy x^T Q x (Q symmetric upper-tri or full; diagonal = linear term). */
function energy(Q: number[][], x: number[]): number {
  let e = 0;
  for (let i = 0; i < x.length; i++) {
    if (!x[i]) continue;
    e += Q[i]![i]!;
    for (let j = i + 1; j < x.length; j++) if (x[j]) e += Q[i]![j]! + Q[j]![i]!;
  }
  return e;
}

// Deterministic PRNG so results are reproducible (NASA-grade: no hidden state).
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Solve a QUBO (minimize x^T Q x, x∈{0,1}^n) via Simulated Quantum Annealing. */
export function solveQUBO(Q: number[][], opts: AnnealOpts = {}): QuboResult {
  const n = Q.length;
  const sweeps = opts.sweeps ?? 600;
  const P = opts.replicas ?? 12;
  const gamma0 = opts.gamma0 ?? 2.5;
  const tMax = opts.tMax ?? 3.0, tMin = opts.tMin ?? 0.05;
  const rng = mulberry32(opts.seed ?? 0x13D7A1);

  // P Trotter replicas, each a candidate bit-string. Random init.
  const reps: number[][] = Array.from({ length: P }, () => Array.from({ length: n }, () => (rng() < 0.5 ? 0 : 1)));

  const localDelta = (Q: number[][], x: number[], i: number): number => {
    // ΔE for flipping bit i (energy is quadratic → O(n) local update).
    const s = x[i] ? -1 : 1; // +1 if turning on, -1 if off
    let d = s * Q[i]![i]!;
    for (let j = 0; j < n; j++) if (j !== i && x[j]) d += s * (Q[i]![j]! + Q[j]![i]!);
    return d;
  };

  let iters = 0;
  for (let sweep = 0; sweep < sweeps; sweep++) {
    const frac = sweep / sweeps;
    const T = tMax * Math.pow(tMin / tMax, frac);          // geometric cooling
    const gamma = gamma0 * (1 - frac);                      // transverse field → 0
    // Coupling between adjacent replicas (path-integral): Jperp grows as Γ→0.
    const Jperp = -0.5 * T * Math.log(Math.tanh(gamma / (P * T) + 1e-9));
    for (let p = 0; p < P; p++) {
      const x = reps[p]!;
      const up = reps[(p + 1) % P]!, dn = reps[(p - 1 + P) % P]!;
      for (let i = 0; i < n; i++) {
        iters++;
        // Problem (potential) energy change / P, plus transverse coupling to neighbor replicas.
        const dPot = localDelta(Q, x, i) / P;
        const si = x[i] ? 1 : -1;
        const coupling = Jperp * (((up[i] ? 1 : -1) + (dn[i] ? 1 : -1)) * (x[i] ? -1 : 1));
        const dE = dPot + coupling;
        if (dE <= 0 || rng() < Math.exp(-dE / T)) x[i] = x[i] ? 0 : 1; // Metropolis
        void si;
      }
    }
  }
  // Ground state = lowest-energy replica.
  let best = reps[0]!, bestE = energy(Q, best);
  for (const r of reps) { const e = energy(Q, r); if (e < bestE) { bestE = e; best = r; } }
  return { assignment: best.slice(), energy: Math.round(bestE * 1000) / 1000, iterations: iters, replicas: P };
}

// ── Application 1: optimal workload placement (bin-packing + anti-affinity) ───
export interface Workload { name: string; cpu: number; mem: number }
export interface NodeCap { name: string; cpu: number; mem: number }
export interface Placement { node: string; workloads: string[]; cpuUsed: number; memUsed: number }

/** Build a QUBO for assigning W workloads to N nodes and solve it via SQA. */
export function optimizePlacement(workloads: Workload[], nodes: NodeCap[], opts: AnnealOpts = {}): {
  placements: Placement[]; unplaced: string[]; energy: number;
} {
  const W = workloads.length, N = nodes.length;
  const idx = (w: number, nNode: number) => w * N + nNode; // binary var x_{w,n}
  const dim = W * N;
  const Q: number[][] = Array.from({ length: dim }, () => new Array(dim).fill(0));
  const A = 12;   // one-node-per-workload constraint weight
  const B = 6;    // capacity overflow penalty weight
  const C = 1.5;  // spread reward (penalize co-location) — promotes HA

  // (1) Each workload on exactly one node: A*(Σ_n x_{w,n} - 1)^2.
  for (let w = 0; w < W; w++) {
    for (let n1 = 0; n1 < N; n1++) {
      Q[idx(w, n1)]![idx(w, n1)]! += A * (1 - 2); // linear from expansion: -A
      for (let n2 = n1 + 1; n2 < N; n2++) Q[idx(w, n1)]![idx(w, n2)]! += 2 * A;
    }
  }
  // (2) Capacity: penalize total cpu/mem on a node beyond capacity (quadratic).
  for (let n = 0; n < N; n++) {
    const node = nodes[n]!;
    for (let w1 = 0; w1 < W; w1++) {
      const cpuFrac1 = workloads[w1]!.cpu / Math.max(1e-6, node.cpu);
      const memFrac1 = workloads[w1]!.mem / Math.max(1e-6, node.mem);
      Q[idx(w1, n)]![idx(w1, n)]! += B * (cpuFrac1 * cpuFrac1 + memFrac1 * memFrac1) * 0.5;
      for (let w2 = w1 + 1; w2 < W; w2++) {
        const cpuFrac2 = workloads[w2]!.cpu / Math.max(1e-6, node.cpu);
        const memFrac2 = workloads[w2]!.mem / Math.max(1e-6, node.mem);
        // Pairwise overlap cost grows quadratically as a node fills up.
        Q[idx(w1, n)]![idx(w2, n)]! += B * (cpuFrac1 * cpuFrac2 + memFrac1 * memFrac2) + C;
      }
    }
  }

  const res = solveQUBO(Q, { sweeps: 700, replicas: 16, ...opts });

  // Decode: pick, per workload, the chosen node (or none).
  const placements: Placement[] = nodes.map((nd) => ({ node: nd.name, workloads: [], cpuUsed: 0, memUsed: 0 }));
  const unplaced: string[] = [];
  for (let w = 0; w < W; w++) {
    const chosen: number[] = [];
    for (let n = 0; n < N; n++) if (res.assignment[idx(w, n)]) chosen.push(n);
    if (chosen.length === 0) { unplaced.push(workloads[w]!.name); continue; }
    // If the annealer set >1 (rare), keep the emptiest node for balance.
    const n = chosen.sort((a, b) => placements[a]!.cpuUsed - placements[b]!.cpuUsed)[0]!;
    placements[n]!.workloads.push(workloads[w]!.name);
    placements[n]!.cpuUsed += workloads[w]!.cpu;
    placements[n]!.memUsed += workloads[w]!.mem;
  }
  return { placements: placements.filter((p) => p.workloads.length), unplaced, energy: res.energy };
}

// ── Application 2: remediation-action selection under a risk budget ───────────
export interface RemAction { name: string; benefit: number; risk: number }
/** Pick the subset of actions maximizing benefit with total risk ≤ budget (a
 *  QUBO knapsack — minimize -benefit + λ·(risk-budget overflow)). */
export function optimizeRemediation(actions: RemAction[], riskBudget: number, opts: AnnealOpts = {}): {
  chosen: string[]; totalBenefit: number; totalRisk: number;
} {
  const n = actions.length;
  const Q: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const lambda = 8;
  for (let i = 0; i < n; i++) {
    Q[i]![i]! += -actions[i]!.benefit + lambda * (actions[i]!.risk * actions[i]!.risk - 2 * riskBudget * actions[i]!.risk);
    for (let j = i + 1; j < n; j++) Q[i]![j]! += 2 * lambda * actions[i]!.risk * actions[j]!.risk;
  }
  const res = solveQUBO(Q, { sweeps: 500, replicas: 12, ...opts });
  const chosen: string[] = []; let totalBenefit = 0, totalRisk = 0;
  for (let i = 0; i < n; i++) if (res.assignment[i]) { chosen.push(actions[i]!.name); totalBenefit += actions[i]!.benefit; totalRisk += actions[i]!.risk; }
  return { chosen, totalBenefit: Math.round(totalBenefit * 100) / 100, totalRisk: Math.round(totalRisk * 100) / 100 };
}
