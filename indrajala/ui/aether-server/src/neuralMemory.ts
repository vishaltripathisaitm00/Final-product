/**
 * INDRAJĀLA Neural Memory — TypeScript BFF Layer
 * ================================================
 * Provides the BFF with access to all neural engine memory capabilities:
 *
 *   1. MemCube  — 3-tier unified memory (plaintext / activation / parametric)
 *                 Mirrors MemOS v2 architecture (EMNLP 2025)
 *   2. Temporal KG  — timestamped fact graph with decay and multi-hop traversal
 *   3. Adaptive Reasoner  — AGoT (CoT/ToT/GoT selector) run natively in TS
 *   4. Reflexion Memory   — episodic self-critique store for cross-session learning
 *   5. Confidence Calibrator — CritiCal-inspired calibration without LLM call overhead
 *
 * All persistence is JSON-file backed (no external DB). Air-gap safe.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { createHash } from "node:crypto";

// ── Types ─────────────────────────────────────────────────────────────────────

export type MemTier = "plaintext" | "activation" | "parametric";

export interface MemCubeEntry {
  id:          string;
  content:     string;
  tier:        MemTier;
  provenance:  string;
  importance:  number;       // 0.0–1.0
  decayScore:  number;       // 0.0–1.0; decreases over time
  tags:        string[];
  metadata:    Record<string, unknown>;
  timestamp:   number;       // unix ms
  version:     number;
}

export interface TemporalFact {
  id:         string;
  subject:    string;
  predicate:  string;
  object:     string;
  tStart:     number;        // unix ms
  tEnd:       number | null; // null = still valid
  confidence: number;
  source:     string;
  txTime:     number;
}

export interface ReflexionEpisode {
  id:         string;
  task:       string;
  reflection: string;        // failure analysis
  success:    boolean;
  timestamp:  number;
}

export interface MemoryRecallResult {
  id:       string;
  content:  string;
  tier:     MemTier;
  score:    number;
  tags:     string[];
}

export interface ReasoningStep {
  thought:  string;
  action:   string;
  score:    number;
  children: ReasoningStep[];
  terminal: boolean;
}

// ── Complexity estimator (AGoT heuristic, no LLM required) ───────────────────

function estimateComplexity(text: string): "LOW" | "MEDIUM" | "HIGH" {
  const words  = text.split(/\s+/).length;
  const subs   = (text.match(/\b(why|how|what|explain|compare|analyse|analyze|evaluate|design|implement)\b/gi) ?? []).length;
  const conj   = (text.match(/\b(and|while|whereas|but|also|additionally|furthermore)\b/gi) ?? []).length;
  const score  = words / 20 + subs * 1.5 + conj * 0.8;
  if (score < 3)  return "LOW";
  if (score < 8)  return "MEDIUM";
  return "HIGH";
}

// ── Tokenizer + TF-IDF ───────────────────────────────────────────────────────

const STOPWORDS = new Set(
  "the and for with from into this that what how are was you your have has " +
  "but not any can all its out use let did now will would could they them their there".split(" ")
);

function tokenize(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/g).filter(t => t.length >= 3 && !STOPWORDS.has(t));
}

function computeTf(tokens: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of tokens) counts[t] = (counts[t] ?? 0) + 1;
  const denom = Math.max(tokens.length, 1);
  const tf: Record<string, number> = {};
  for (const [k, v] of Object.entries(counts)) tf[k] = v / denom;
  return tf;
}

function cosineTfIdf(
  qTf: Record<string, number>,
  dTf: Record<string, number>,
  idf: Record<string, number>,
): number {
  let dot = 0, qNorm = 0, dNorm = 0;
  const allKeys = new Set([...Object.keys(qTf), ...Object.keys(dTf)]);
  for (const t of allKeys) {
    const w = idf[t] ?? 1;
    const qv = (qTf[t] ?? 0) * w;
    const dv = (dTf[t] ?? 0) * w;
    dot   += qv * dv;
    qNorm += qv * qv;
    dNorm += dv * dv;
  }
  if (qNorm === 0 || dNorm === 0) return 0;
  return dot / (Math.sqrt(qNorm) * Math.sqrt(dNorm));
}

// ── MemCube Store ─────────────────────────────────────────────────────────────

const TIER_QUOTA: Record<MemTier, number> = {
  plaintext:   5_000,
  activation:    500,
  parametric:     50,
};

export class NeuralMemoryStore {
  private cubes:      MemCubeEntry[]      = [];
  private facts:      TemporalFact[]      = [];
  private reflexion:  ReflexionEpisode[]  = [];
  private loaded      = false;

  constructor(private readonly dataDir: string) {}

  private get cubePath()     { return join(this.dataDir, "neural_memcube.json"); }
  private get factPath()     { return join(this.dataDir, "neural_tkg.json"); }
  private get reflexionPath(){ return join(this.dataDir, "neural_reflexion.json"); }

  // ── Persistence ─────────────────────────────────────────────────────────────

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    await mkdir(this.dataDir, { recursive: true }).catch(() => {});
    try {
      if (existsSync(this.cubePath))
        this.cubes = JSON.parse(await readFile(this.cubePath, "utf8")) as MemCubeEntry[];
      if (existsSync(this.factPath))
        this.facts = JSON.parse(await readFile(this.factPath, "utf8")) as TemporalFact[];
      if (existsSync(this.reflexionPath))
        this.reflexion = JSON.parse(await readFile(this.reflexionPath, "utf8")) as ReflexionEpisode[];
    } catch { /* corrupt → start fresh */ }
  }

  private async persist(): Promise<void> {
    await mkdir(this.dataDir, { recursive: true }).catch(() => {});
    await Promise.all([
      writeFile(this.cubePath,      JSON.stringify(this.cubes),     { mode: 0o600 }).catch(() => {}),
      writeFile(this.factPath,      JSON.stringify(this.facts),     { mode: 0o600 }).catch(() => {}),
      writeFile(this.reflexionPath, JSON.stringify(this.reflexion), { mode: 0o600 }).catch(() => {}),
    ]);
  }

  // ── MemCube write ──────────────────────────────────────────────────────────

  async write(opts: {
    content:    string;
    tier?:      MemTier;
    provenance?: string;
    importance?: number;
    tags?:       string[];
    metadata?:   Record<string, unknown>;
  }): Promise<MemCubeEntry> {
    await this.ensureLoaded();
    const { content, tier = "plaintext", provenance = "", importance = 0.5, tags = [], metadata = {} } = opts;

    const id = "mc_" + createHash("sha256").update(`${content}${provenance}${Date.now()}`).digest("hex").slice(0, 12);
    const cube: MemCubeEntry = {
      id, content, tier, provenance, importance,
      decayScore: 1.0, tags, metadata,
      timestamp: Date.now(), version: 1,
    };

    // Evict if over quota
    const sameTier = this.cubes.filter(c => c.tier === tier);
    while (sameTier.length >= TIER_QUOTA[tier]) {
      const victim = sameTier.reduce((a, b) => this._cubeScore(a) < this._cubeScore(b) ? a : b);
      this.cubes = this.cubes.filter(c => c.id !== victim.id);
      sameTier.splice(sameTier.indexOf(victim), 1);
    }

    this.cubes.push(cube);
    await this.persist();
    return cube;
  }

  private _cubeScore(c: MemCubeEntry): number {
    const ageSec = (Date.now() - c.timestamp) / 1000;
    const recency = 1.0 / (1.0 + ageSec / 3600.0);
    return c.decayScore * c.importance * recency;
  }

  // ── MemCube recall ─────────────────────────────────────────────────────────

  async recall(query: string, topK = 10, tier?: MemTier): Promise<MemoryRecallResult[]> {
    await this.ensureLoaded();
    const qTokens = tokenize(query);
    const qTf     = computeTf(qTokens);
    const n       = this.cubes.length;

    // Build IDF from corpus
    const df: Record<string, number> = {};
    for (const c of this.cubes) {
      const seen = new Set(tokenize(c.content));
      for (const t of seen) df[t] = (df[t] ?? 0) + 1;
    }
    const idf: Record<string, number> = {};
    for (const [t, count] of Object.entries(df)) {
      idf[t] = Math.log((1 + n) / (1 + count)) + 1;
    }

    return this.cubes
      .filter(c => !tier || c.tier === tier)
      .map(c => {
        const dTf   = computeTf(tokenize(c.content));
        const sim   = cosineTfIdf(qTf, dTf, idf);
        const score = sim * 0.7 + c.importance * 0.2 + c.decayScore * 0.1;
        return { id: c.id, content: c.content, tier: c.tier, score: Math.round(score * 1000) / 1000, tags: c.tags };
      })
      .filter(r => r.score > 0.01)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  // ── Temporal KG ───────────────────────────────────────────────────────────

  async addFact(opts: {
    subject:    string;
    predicate:  string;
    object:     string;
    confidence?: number;
    source?:     string;
    tEnd?:       number | null;
  }): Promise<TemporalFact> {
    await this.ensureLoaded();
    const { subject, predicate, object: obj, confidence = 1.0, source = "", tEnd = null } = opts;
    const tStart = Date.now();
    const id = `f_${subject.slice(0,6)}_${predicate.slice(0,4)}_${tStart}`;

    // Expire existing same-triple open facts
    for (const f of this.facts) {
      if (f.subject === subject && f.predicate === predicate && f.object === obj && f.tEnd === null) {
        f.tEnd = tStart;
      }
    }

    const fact: TemporalFact = { id, subject, predicate, object: obj, tStart, tEnd, confidence, source, txTime: tStart };
    this.facts.push(fact);
    await this.persist();
    return fact;
  }

  async queryFacts(subject?: string, predicate?: string, obj?: string, atTime?: number): Promise<TemporalFact[]> {
    await this.ensureLoaded();
    const t = atTime ?? Date.now();
    return this.facts.filter(f => {
      if (subject   && f.subject   !== subject)   return false;
      if (predicate && f.predicate !== predicate) return false;
      if (obj       && f.object    !== obj)       return false;
      if (f.tStart > t)                           return false;
      if (f.tEnd !== null && f.tEnd < t)          return false;
      return true;
    }).sort((a, b) => b.tStart - a.tStart);
  }

  // ── Reflexion Memory ──────────────────────────────────────────────────────

  async addReflexion(task: string, reflection: string, success: boolean): Promise<void> {
    await this.ensureLoaded();
    const id = `rx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.reflexion.push({ id, task, reflection, success, timestamp: Date.now() });
    if (this.reflexion.length > 500) this.reflexion.shift();
    await this.persist();
  }

  async recallReflexions(task: string, topK = 3): Promise<string[]> {
    await this.ensureLoaded();
    const taskWords = new Set(task.toLowerCase().split(/\s+/));
    const scored = this.reflexion
      .filter(r => !r.success)
      .map(r => {
        const rWords  = new Set(r.task.toLowerCase().split(/\s+/));
        const overlap = [...taskWords].filter(w => rWords.has(w)).length;
        return { r, overlap };
      })
      .sort((a, b) => b.overlap - a.overlap)
      .slice(0, topK);
    return scored.map(s => s.r.reflection);
  }

  // ── Adaptive Reasoning (AGoT — heuristic TS port) ────────────────────────

  adaptiveReason(problem: string): ReasoningStep {
    const complexity = estimateComplexity(problem);
    const mode       = complexity === "LOW" ? "chain" : complexity === "MEDIUM" ? "tree" : "graph";

    const root: ReasoningStep = {
      thought:  `[${mode.toUpperCase()}] Analysing: ${problem.slice(0, 100)}`,
      action:   "decompose",
      score:    0.7,
      children: [],
      terminal: false,
    };

    if (mode === "chain") {
      root.children.push({
        thought:  `Step-by-step reasoning for: ${problem.slice(0, 60)}`,
        action:   "conclude",
        score:    0.8,
        children: [],
        terminal: true,
      });
    } else if (mode === "tree") {
      const branches = ["Approach A: direct analysis", "Approach B: comparative analysis", "Approach C: causal analysis"];
      root.children = branches.map((b, i) => ({
        thought:  b, action: "evaluate",
        score:    0.6 + i * 0.05,
        children: [], terminal: i === 0,
      }));
    } else {
      // GoT: decompose into sub-problems
      const subs = ["Sub-problem 1: identify root cause", "Sub-problem 2: assess impact", "Sub-problem 3: propose remediation"];
      root.children = subs.map((s, i) => ({
        thought:  s, action: "solve_sub",
        score:    0.75, children: [],
        terminal: i === subs.length - 1,
      }));
    }

    return root;
  }

  // ── Confidence calibration (CritiCal heuristic) ──────────────────────────

  calibrateConfidence(answer: string, question: string): number {
    const aLen    = answer.split(/\s+/).length;
    const qLen    = question.split(/\s+/).length;
    const hasNums = /\d/.test(answer);
    const hasQ    = answer.includes("?");
    const vague   = /\b(maybe|perhaps|might|possibly|unclear|uncertain)\b/i.test(answer);
    const definitive = /\b(is|are|will|must|always|never|definitely)\b/i.test(answer);

    let conf = 0.5;
    if (aLen > 20)    conf += 0.1;
    if (aLen > 50)    conf += 0.1;
    if (hasNums)      conf += 0.05;
    if (vague)        conf -= 0.15;
    if (hasQ)         conf -= 0.1;
    if (definitive)   conf += 0.1;
    if (aLen < qLen)  conf -= 0.1;

    return Math.max(0.05, Math.min(0.98, conf));
  }

  // ── Decay all cubes ───────────────────────────────────────────────────────

  async decayAll(halfLifeHours = 24): Promise<void> {
    await this.ensureLoaded();
    const now    = Date.now();
    const hlMs   = halfLifeHours * 3600_000;
    for (const c of this.cubes) {
      const age = now - c.timestamp;
      c.decayScore *= Math.pow(0.5, age / hlMs);
    }
    await this.persist();
  }

  // ── Session compression (MemOS folding) ──────────────────────────────────

  async compressSession(sessionId: string): Promise<MemCubeEntry | null> {
    await this.ensureLoaded();
    const sessionCubes = this.cubes.filter(c => c.tier === "plaintext" && c.provenance === sessionId);
    if (sessionCubes.length === 0) return null;

    const combined = sessionCubes.map(c => c.content.slice(0, 100)).join("; ");
    return this.write({
      content:    `[SESSION:${sessionId}] ${combined}`,
      tier:       "activation",
      provenance: sessionId,
      importance: 0.85,
      tags:       ["session_summary"],
      metadata:   { sourceCount: sessionCubes.length },
    });
  }

  // ── Stats ─────────────────────────────────────────────────────────────────

  async stats(): Promise<Record<string, unknown>> {
    await this.ensureLoaded();
    const byTier: Record<string, number> = {};
    for (const c of this.cubes) byTier[c.tier] = (byTier[c.tier] ?? 0) + 1;
    const now    = Date.now();
    const active = this.facts.filter(f => f.tStart <= now && (f.tEnd === null || f.tEnd > now)).length;
    return {
      memcube:     { total: this.cubes.length, byTier },
      tkg:         { total: this.facts.length, active },
      reflexion:   { total: this.reflexion.length },
      titans_ltm:  { entries: this._titansEpisodes.length },
      moe:         { totalRouted: this._moeHistory.length },
      affect:      this._getAffectStats(),
    };
  }

  // ── Titans LTM — test-time neural memory (TypeScript port) ────────────────
  // Lightweight port: keyword overlap scoring rather than actual gradient updates.
  // The Python engine handles the full neural version; this covers the BFF tier.

  private _titansEpisodes: Array<{ text: string; keywords: string[]; surprise: number; ts: number }> = [];

  titansMemorise(text: string): number {
    const kw = this._tokenize(text).slice(0, 20);
    const surprise = this._titansSuprise(text);
    if (surprise > 0.05 && this._titansEpisodes.length < 2000) {
      this._titansEpisodes.push({ text: text.slice(0, 400), keywords: kw, surprise, ts: Date.now() });
      if (this._titansEpisodes.length > 2000) this._titansEpisodes.shift();
    }
    return surprise;
  }

  titansRetrieve(query: string, topK = 5): Array<{ text: string; score: number }> {
    const q = new Set(this._tokenize(query));
    if (q.size === 0) return [];
    return this._titansEpisodes
      .map(ep => {
        const overlap = ep.keywords.filter(k => q.has(k)).length / Math.max(q.size, 1);
        return { text: ep.text, score: overlap * (0.7 + 0.3 * Math.min(ep.surprise, 1)) };
      })
      .filter(r => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  private _titansSuprise(text: string): number {
    const kw = new Set(this._tokenize(text));
    if (kw.size === 0) return 0;
    // How many words are novel (not seen in recent episodes)?
    const recent = this._titansEpisodes.slice(-20);
    const seen = new Set(recent.flatMap(e => e.keywords));
    const novelty = [...kw].filter(w => !seen.has(w)).length / kw.size;
    return Math.round(novelty * 1000) / 1000;
  }

  private _tokenize(text: string): string[] {
    return (text.toLowerCase().match(/[a-z]{3,}/g) ?? [])
      .filter(w => !["the","and","for","are","but","not","you","all","can","her","was","one","our","out","day","get","has","him","his","how","man","new","now","old","see","two","way","who","boy","did","its","let","put","say","she","too","use"].includes(w));
  }

  // ── MoE Router — TypeScript lightweight expert selector ──────────────────

  private _moeHistory: Array<{ query: string; experts: string[]; ts: number }> = [];

  private readonly _MOE_EXPERTS: Record<string, string[]> = {
    math_expert:     ["calculate","compute","equation","formula","math","solve","probability"],
    code_expert:     ["code","function","class","bug","error","debug","api","typescript","python"],
    logic_expert:    ["why","because","therefore","implies","prove","logic","deduce","analyse"],
    factual_expert:  ["what","who","when","where","history","define","explain","research"],
    creative_expert: ["write","story","creative","poem","imagine","design","generate"],
    infra_expert:    ["kubernetes","k8s","pod","deploy","helm","docker","service","cluster","terraform"],
    security_expert: ["security","vulnerability","cve","exploit","attack","breach","rbac","compliance"],
    planning_expert: ["plan","strategy","steps","roadmap","schedule","phase","architecture"],
  };

  routeQuery(query: string): { experts: string[]; weights: number[]; modules: string[] } {
    const tokens = new Set(this._tokenize(query));
    const scores: Array<{ name: string; score: number }> = [];

    for (const [name, kws] of Object.entries(this._MOE_EXPERTS)) {
      const hits = kws.filter(kw => tokens.has(kw) || query.toLowerCase().includes(kw)).length;
      scores.push({ name, score: hits / kws.length });
    }

    scores.sort((a, b) => b.score - a.score);
    const top2 = scores.slice(0, 2).filter(s => s.score > 0);
    if (top2.length === 0) top2.push({ name: "factual_expert", score: 0.1 });

    const total = top2.reduce((s, x) => s + x.score, 0) || 1;
    const experts = top2.map(e => e.name);
    const weights = top2.map(e => Math.round(e.score / total * 1000) / 1000);

    // Module recommendations
    const MODULE_MAP: Record<string, string[]> = {
      math_expert:     ["matrix_of_thought", "direct"],
      code_expert:     ["symbolic_solver", "direct"],
      logic_expert:    ["agot", "matrix_of_thought"],
      factual_expert:  ["self_rag", "hipporag"],
      creative_expert: ["self_play", "direct"],
      infra_expert:    ["symbolic_solver", "self_rag", "dreamer"],
      security_expert: ["symbolic_solver", "self_rag"],
      planning_expert: ["lats", "matrix_of_thought"],
    };
    const modules = [...new Set(experts.flatMap(e => MODULE_MAP[e] ?? ["direct"]))];

    this._moeHistory.push({ query: query.slice(0, 80), experts, ts: Date.now() });
    if (this._moeHistory.length > 500) this._moeHistory.shift();

    return { experts, weights, modules };
  }

  // ── Affect Engine — emotion detection ─────────────────────────────────────

  private _affectHistory: Array<{ valence: number; arousal: number; label: string; ts: number }> = [];

  private readonly _AFFECT_LEXICON: Record<string, [number, number]> = {
    amazing: [0.9, 0.8], error: [-0.5, 0.6], crash: [-0.7, 0.8], fail: [-0.6, 0.5],
    urgent: [0.0, 0.9], critical: [-0.3, 0.9], excited: [0.8, 0.9], great: [0.7, 0.5],
    broken: [-0.6, 0.6], angry: [-0.7, 0.8], frustrated: [-0.6, 0.7], panic: [-0.5, 0.9],
    disaster: [-0.8, 0.9], emergency: [-0.3, 0.9], outage: [-0.7, 0.8], incident: [-0.5, 0.7],
    alert: [-0.2, 0.8], warning: [-0.3, 0.7], good: [0.6, 0.0], perfect: [0.9, 0.4],
    excellent: [0.8, 0.6], calm: [0.5, -0.7], stable: [0.4, -0.6], sad: [-0.7, -0.5],
    tired: [-0.3, -0.7], slow: [-0.2, -0.5], attack: [-0.7, 0.8], breach: [-0.7, 0.8],
    exploit: [-0.6, 0.7], vulnerability: [-0.5, 0.6], help: [0.1, 0.3], success: [0.8, 0.5],
  };

  detectAffect(text: string): { valence: number; arousal: number; label: string; intensity: number } {
    const tokens = (text.toLowerCase().match(/[a-z]+/g) ?? []);
    let vSum = 0, aSum = 0, hits = 0;
    let negate = false;

    for (const tok of tokens) {
      if (["not","never","no","cannot","cant"].includes(tok)) { negate = true; continue; }
      const entry = this._AFFECT_LEXICON[tok];
      if (entry) {
        let [v, a] = entry;
        if (negate) { v = -v * 0.6; negate = false; }
        vSum += v; aSum += a; hits++;
      }
    }

    const v = hits > 0 ? Math.max(-1, Math.min(1, vSum / hits)) : 0;
    const a = hits > 0 ? Math.max(-1, Math.min(1, aSum / hits)) : 0;
    const intensity = Math.min(1, Math.sqrt(v * v + a * a));

    const label = v >= 0.3 && a >= 0.3 ? "enthusiastic"
      : v >= 0.3 ? "positive"
      : v < -0.3 && a >= 0.4 ? "frustrated"
      : v < -0.3 && a >= 0 ? "concerned"
      : v < -0.3 ? "negative"
      : a >= 0.5 ? "tense"
      : "neutral";

    this._affectHistory.push({ valence: Math.round(v*1000)/1000, arousal: Math.round(a*1000)/1000, label, ts: Date.now() });
    if (this._affectHistory.length > 100) this._affectHistory.shift();

    return { valence: Math.round(v*1000)/1000, arousal: Math.round(a*1000)/1000, label, intensity: Math.round(intensity*1000)/1000 };
  }

  adaptTone(response: string, label: string, intensity: number): string {
    if (intensity < 0.2) return response;
    const prefixes: Record<string, string> = {
      frustrated: "I understand this is challenging. ",
      concerned:  "Let me help clarify this. ",
      tense:      "Let me address this quickly. ",
      enthusiastic: "Great to see your enthusiasm! ",
      negative:   "I hear you. ",
    };
    return (prefixes[label] ?? "") + response;
  }

  private _getAffectStats(): Record<string, unknown> {
    if (this._affectHistory.length === 0) return { observations: 0 };
    const recent = this._affectHistory.slice(-5);
    const labels: Record<string, number> = {};
    for (const h of this._affectHistory) labels[h.label] = (labels[h.label] ?? 0) + 1;
    const dominant = Object.entries(labels).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "neutral";
    const latest = this._affectHistory[this._affectHistory.length - 1]!;
    return { observations: this._affectHistory.length, dominant, latest };
  }

  // ── Self-RAG relevance grading ─────────────────────────────────────────────

  gradeRelevance(query: string, passages: Array<{ text: string; id: string }>): Array<{ id: string; isrel: "yes" | "no"; score: number }> {
    const qTokens = new Set(this._tokenize(query));
    return passages.map(p => {
      const pTokens = new Set(this._tokenize(p.text));
      const overlap = [...qTokens].filter(t => pTokens.has(t)).length / Math.max(qTokens.size, 1);
      return { id: p.id, isrel: overlap >= 0.25 ? "yes" as const : "no" as const, score: Math.round(overlap * 1000) / 1000 };
    });
  }

  // ── Matrix of Thought (TypeScript lightweight) ────────────────────────────

  matrixOfThought(problem: string): { subQuestions: string[]; scores: number[]; bestAngle: string } {
    const templates = [
      `What is the core concept needed to address: '${problem.slice(0, 60)}'?`,
      `What evidence supports or refutes: '${problem.slice(0, 60)}'?`,
      `What are the main steps or components of: '${problem.slice(0, 60)}'?`,
      `What risks or edge cases apply to: '${problem.slice(0, 60)}'?`,
    ];
    // Heuristic scoring: which sub-question contains the most query keywords
    const qTokens = new Set(this._tokenize(problem));
    const scores = templates.map(t => {
      const tTokens = new Set(this._tokenize(t));
      return [...qTokens].filter(w => tTokens.has(w)).length / Math.max(qTokens.size, 1);
    });
    const bestIdx = scores.indexOf(Math.max(...scores));
    return { subQuestions: templates, scores, bestAngle: templates[bestIdx] ?? templates[0]! };
  }
}

// ── Singleton ─────────────────────────────────────────────────────────────────

let _store: NeuralMemoryStore | null = null;

export function getNeuralMemory(): NeuralMemoryStore {
  if (_store) return _store;
  const dir = process.env.INDRAJALA_DATA_DIR
    ?? `${process.env.HOME ?? ""}/.local/share/indrajala`;
  _store = new NeuralMemoryStore(join(dir, "neural_v2"));
  return _store;
}
