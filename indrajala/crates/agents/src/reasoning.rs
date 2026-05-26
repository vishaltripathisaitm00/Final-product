//! Phase 3 metacognition and multi-algorithm reasoning.
//!
//! Rust owns task routing, confidence tracking, strategy escalation, Tree of
//! Thoughts branching, and MCTS control flow. The sidecar only supplies bounded
//! JSON payloads for natural-language judgments.

use std::sync::Arc;

use chrono::{DateTime, Utc};
use serde::{de::DeserializeOwned, Deserialize, Serialize};

use crate::{
    megatron::{
        AdaptiveThoughtGraph, NeuroSymbolicEngine, SymbolicSolveRequest, ThoughtGraphRequest,
    },
    memory::{few_shot_context, HttpMemoryStore, MemoryStore, SimilarEpisode},
    react::{LlmSidecar, SidecarChatRequest, SidecarMessage},
};

const DEFAULT_REASONING_MODEL: &str = "llama-3.1-8b-instant";
const LOW_CONFIDENCE_THRESHOLD: f32 = 62.0;

#[derive(Debug, thiserror::Error)]
pub enum ReasoningError {
    #[error("invalid reasoning request: {0}")]
    InvalidRequest(String),
    #[error("sidecar error: {0}")]
    Sidecar(String),
    #[error("JSON parse error: {0}")]
    Parse(String),
}

pub type ReasoningResult<T> = Result<T, ReasoningError>;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TaskClass {
    SimpleQuestion,
    OperationalInspection,
    Remediation,
    SecurityCritical,
    CodeOrConfigChange,
    Research,
    Formalizable,
    Ambiguous,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ReasoningStrategy {
    Direct,
    ChainOfThought,
    TreeOfThoughts,
    MonteCarloTreeSearch,
    AdaptiveGraphOfThoughts,
    NeuroSymbolicSolver,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoutedTask {
    pub task_class: TaskClass,
    pub strategy: ReasoningStrategy,
    pub confidence: f32,
    pub reasons: Vec<String>,
    pub llm_classified: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReasoningRunRequest {
    pub query: String,
    #[serde(default)]
    pub namespace: Option<String>,
    #[serde(default = "default_reasoning_model")]
    pub model: String,
    #[serde(default = "default_max_depth")]
    pub max_depth: usize,
    #[serde(default = "default_exploration_budget")]
    pub exploration_budget: usize,
    #[serde(default = "default_use_persistent_memory")]
    pub use_persistent_memory: bool,
}

impl ReasoningRunRequest {
    pub fn new(query: impl Into<String>) -> Self {
        Self {
            query: query.into(),
            namespace: None,
            model: default_reasoning_model(),
            max_depth: default_max_depth(),
            exploration_budget: default_exploration_budget(),
            use_persistent_memory: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReasoningStep {
    pub label: String,
    pub content: String,
    pub confidence: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CritiqueReport {
    pub critique: String,
    pub flaws: Vec<String>,
    pub confidence: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThoughtBranch {
    pub thought: String,
    pub score: f32,
    pub confidence: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MctsTraceNode {
    pub node_id: usize,
    pub parent_id: Option<usize>,
    pub action: String,
    pub visits: u32,
    pub value: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReasoningRunResult {
    pub routed: RoutedTask,
    pub selected_strategy: ReasoningStrategy,
    pub escalated_from: Option<ReasoningStrategy>,
    pub answer: String,
    pub confidence: f32,
    pub steps: Vec<ReasoningStep>,
    pub critique: Option<CritiqueReport>,
    pub similar_episodes: Vec<SimilarEpisode>,
    pub mcts_trace: Vec<MctsTraceNode>,
    pub started_at: DateTime<Utc>,
    pub completed_at: DateTime<Utc>,
}

pub struct ReasoningRouter;

impl ReasoningRouter {
    pub fn route(query: &str) -> RoutedTask {
        let lower = query.to_ascii_lowercase();
        let mut reasons = Vec::new();
        let mut score = 45.0_f32;

        let task_class = if contains_any(
            &lower,
            &[
                "delete",
                "destroy",
                "drop",
                "secret",
                "rbac",
                "privilege",
                "vulnerability",
            ],
        ) {
            reasons.push("security/destructive keyword detected".to_string());
            score += 35.0;
            TaskClass::SecurityCritical
        } else if contains_any(
            &lower,
            &[
                "fix",
                "heal",
                "repair",
                "crashloop",
                "not running",
                "failing",
                "restart",
            ],
        ) {
            reasons.push("remediation intent detected".to_string());
            score += 32.0;
            TaskClass::Remediation
        } else if contains_any(
            &lower,
            &["write", "code", "patch", "manifest", "yaml", "config"],
        ) {
            reasons.push("code/config generation intent detected".to_string());
            score += 28.0;
            TaskClass::CodeOrConfigChange
        } else if contains_any(
            &lower,
            &["why", "inspect", "status", "logs", "pods", "namespace"],
        ) {
            reasons.push("inspection keyword detected".to_string());
            score += 24.0;
            TaskClass::OperationalInspection
        } else if contains_any(
            &lower,
            &["research", "compare", "paper", "cve", "benchmark"],
        ) {
            reasons.push("research keyword detected".to_string());
            score += 22.0;
            TaskClass::Research
        } else if contains_any(
            &lower,
            &[
                "prove",
                "theorem",
                "formal",
                "constraint",
                "smt",
                "pddl",
                "forall",
                "exists",
                "invariant",
            ],
        ) {
            reasons.push("formalizable symbolic task detected".to_string());
            score += 34.0;
            TaskClass::Formalizable
        } else if contains_any(&lower, &["architecture", "design", "diagram", "topology"]) {
            reasons.push("graph-of-thought design task detected".to_string());
            score += 30.0;
            TaskClass::Ambiguous
        } else if query.split_whitespace().count() <= 12 {
            reasons.push("short low-risk question".to_string());
            score += 25.0;
            TaskClass::SimpleQuestion
        } else {
            reasons.push("mixed or underspecified request".to_string());
            TaskClass::Ambiguous
        };

        let strategy = match task_class {
            TaskClass::SimpleQuestion => ReasoningStrategy::Direct,
            TaskClass::Formalizable => ReasoningStrategy::NeuroSymbolicSolver,
            TaskClass::OperationalInspection | TaskClass::Research => {
                ReasoningStrategy::ChainOfThought
            }
            TaskClass::Remediation | TaskClass::CodeOrConfigChange => {
                ReasoningStrategy::TreeOfThoughts
            }
            TaskClass::SecurityCritical => ReasoningStrategy::MonteCarloTreeSearch,
            TaskClass::Ambiguous => ReasoningStrategy::AdaptiveGraphOfThoughts,
        };

        RoutedTask {
            task_class,
            strategy,
            confidence: score.clamp(0.0, 100.0),
            reasons,
            llm_classified: false,
        }
    }
}

pub struct MetaReasoningEngine {
    sidecar: Arc<dyn LlmSidecar>,
    memory_store: Option<Arc<dyn MemoryStore>>,
}

impl MetaReasoningEngine {
    pub fn new(sidecar: Arc<dyn LlmSidecar>) -> Self {
        Self {
            sidecar,
            memory_store: None,
        }
    }

    pub fn phase3_default(sidecar: impl LlmSidecar + 'static) -> Self {
        Self {
            sidecar: Arc::new(sidecar),
            memory_store: Some(Arc::new(HttpMemoryStore::from_env())),
        }
    }

    pub fn with_memory_store(mut self, memory_store: Arc<dyn MemoryStore>) -> Self {
        self.memory_store = Some(memory_store);
        self
    }

    pub async fn run(&self, request: ReasoningRunRequest) -> ReasoningResult<ReasoningRunResult> {
        if request.query.trim().is_empty() {
            return Err(ReasoningError::InvalidRequest(
                "query cannot be empty".to_string(),
            ));
        }

        let started_at = Utc::now();
        let mut routed = ReasoningRouter::route(&request.query);
        if routed.task_class == TaskClass::Ambiguous || routed.confidence < 60.0 {
            if let Ok(classified) = self.classify_with_llm(&request, &routed).await {
                routed = classified;
            }
        }

        let similar_episodes = self
            .load_similar(&request)
            .await
            .unwrap_or_else(|_| Vec::new());

        let selected = routed.strategy;
        let mut result = self
            .run_strategy(selected, &request, &routed, &similar_episodes)
            .await?;
        let mut escalated_from = None;
        if result.confidence < LOW_CONFIDENCE_THRESHOLD {
            let escalated = escalate_strategy(selected);
            if escalated != selected {
                escalated_from = Some(selected);
                result = self
                    .run_strategy(escalated, &request, &routed, &similar_episodes)
                    .await?;
                result.selected_strategy = escalated;
            }
        }

        let critique = self
            .critique_answer(&request, &result.answer, result.confidence)
            .await
            .ok();
        let confidence = critique
            .as_ref()
            .map(|critic| result.confidence.min(critic.confidence))
            .unwrap_or(result.confidence);

        Ok(ReasoningRunResult {
            routed,
            selected_strategy: result.selected_strategy,
            escalated_from,
            answer: result.answer,
            confidence,
            steps: result.steps,
            critique,
            similar_episodes,
            mcts_trace: result.mcts_trace,
            started_at,
            completed_at: Utc::now(),
        })
    }

    async fn load_similar(
        &self,
        request: &ReasoningRunRequest,
    ) -> ReasoningResult<Vec<SimilarEpisode>> {
        if !request.use_persistent_memory {
            return Ok(Vec::new());
        }
        let Some(store) = &self.memory_store else {
            return Ok(Vec::new());
        };
        store
            .search_similar(&request.query, 3)
            .await
            .map_err(|error| ReasoningError::Sidecar(error.to_string()))
    }

    async fn classify_with_llm(
        &self,
        request: &ReasoningRunRequest,
        routed: &RoutedTask,
    ) -> ReasoningResult<RoutedTask> {
        #[derive(Deserialize)]
        struct ClassifierJson {
            task_class: TaskClass,
            strategy: ReasoningStrategy,
            confidence: f32,
            reasons: Vec<String>,
        }

        let prompt = format!(
            "Classify this infrastructure/operator request. Return JSON only with task_class, strategy, confidence, reasons.\nAllowed task_class: simple_question, operational_inspection, remediation, security_critical, code_or_config_change, research, formalizable, ambiguous.\nAllowed strategy: direct, chain_of_thought, tree_of_thoughts, monte_carlo_tree_search, adaptive_graph_of_thoughts, neuro_symbolic_solver.\nFallback guess was {:?} with {:?}.\nRequest: {}",
            routed.task_class, routed.strategy, request.query
        );
        let parsed: ClassifierJson = self
            .chat_json(
                &request.model,
                vec![
                    system("You are a fast deterministic task classifier. Output JSON only."),
                    user(prompt),
                ],
                512,
            )
            .await?;
        Ok(RoutedTask {
            task_class: parsed.task_class,
            strategy: parsed.strategy,
            confidence: parsed.confidence.clamp(0.0, 100.0),
            reasons: parsed.reasons,
            llm_classified: true,
        })
    }

    async fn run_strategy(
        &self,
        strategy: ReasoningStrategy,
        request: &ReasoningRunRequest,
        routed: &RoutedTask,
        similar: &[SimilarEpisode],
    ) -> ReasoningResult<StrategyOutput> {
        match strategy {
            ReasoningStrategy::Direct => self.direct_answer(request, routed, similar).await,
            ReasoningStrategy::ChainOfThought => {
                self.plan_with_critique(request, routed, similar).await
            }
            ReasoningStrategy::TreeOfThoughts => {
                self.tree_of_thoughts(request, routed, similar).await
            }
            ReasoningStrategy::MonteCarloTreeSearch => {
                self.mcts_reasoning(request, routed, similar).await
            }
            ReasoningStrategy::AdaptiveGraphOfThoughts => {
                self.adaptive_graph_of_thoughts(request).await
            }
            ReasoningStrategy::NeuroSymbolicSolver => self.neuro_symbolic_solver(request).await,
        }
    }

    async fn direct_answer(
        &self,
        request: &ReasoningRunRequest,
        routed: &RoutedTask,
        similar: &[SimilarEpisode],
    ) -> ReasoningResult<StrategyOutput> {
        #[derive(Deserialize)]
        struct DirectJson {
            answer: String,
            confidence: f32,
        }

        let parsed: DirectJson = self.chat_json(
            &request.model,
            base_messages(
                request,
                similar,
                format!(
                    "Answer directly and concisely. Return JSON only: answer, confidence. Routed task: {:?}.",
                    routed.task_class
                ),
            ),
            1024,
        ).await?;
        Ok(StrategyOutput::new(
            ReasoningStrategy::Direct,
            parsed.answer.clone(),
            parsed.confidence,
            vec![ReasoningStep {
                label: "direct_answer".to_string(),
                content: parsed.answer,
                confidence: parsed.confidence,
            }],
            Vec::new(),
        ))
    }

    async fn plan_with_critique(
        &self,
        request: &ReasoningRunRequest,
        routed: &RoutedTask,
        similar: &[SimilarEpisode],
    ) -> ReasoningResult<StrategyOutput> {
        #[derive(Deserialize)]
        struct PlanJson {
            plan: Vec<String>,
            answer: String,
            confidence: f32,
        }

        let parsed: PlanJson = self.chat_json(
            &request.model,
            base_messages(
                request,
                similar,
                format!(
                    "Create a concise step-by-step operational plan, then final answer. Return JSON only: plan[], answer, confidence. Class: {:?}.",
                    routed.task_class
                ),
            ),
            1536,
        ).await?;
        let mut steps = parsed
            .plan
            .iter()
            .enumerate()
            .map(|(index, step)| ReasoningStep {
                label: format!("plan_{}", index + 1),
                content: step.clone(),
                confidence: parsed.confidence,
            })
            .collect::<Vec<_>>();
        steps.push(ReasoningStep {
            label: "synthesis".to_string(),
            content: parsed.answer.clone(),
            confidence: parsed.confidence,
        });
        Ok(StrategyOutput::new(
            ReasoningStrategy::ChainOfThought,
            parsed.answer,
            parsed.confidence,
            steps,
            Vec::new(),
        ))
    }

    async fn tree_of_thoughts(
        &self,
        request: &ReasoningRunRequest,
        routed: &RoutedTask,
        similar: &[SimilarEpisode],
    ) -> ReasoningResult<StrategyOutput> {
        #[derive(Deserialize)]
        struct BranchesJson {
            branches: Vec<ThoughtBranch>,
        }

        let mut selected_path = Vec::new();
        let mut steps = Vec::new();
        let depth = request.max_depth.clamp(1, 4);
        let mut confidence = 0.0_f32;

        for level in 0..depth {
            let parsed: BranchesJson = self.chat_json(
                &request.model,
                base_messages(
                    request,
                    similar,
                    format!(
                        "Tree-of-Thoughts depth {}. Current selected path: {:?}. Generate 3 candidate next thoughts for class {:?}. Return JSON only: branches[{{thought, score, confidence}}].",
                        level + 1,
                        selected_path,
                        routed.task_class
                    ),
                ),
                1536,
            ).await?;
            let Some(best) = parsed.branches.into_iter().max_by(|a, b| {
                branch_score(a)
                    .partial_cmp(&branch_score(b))
                    .unwrap_or(std::cmp::Ordering::Equal)
            }) else {
                return Err(ReasoningError::Parse(
                    "Tree-of-Thoughts returned no branches".to_string(),
                ));
            };
            confidence = confidence.max(best.confidence);
            selected_path.push(best.thought.clone());
            steps.push(ReasoningStep {
                label: format!("tot_depth_{}", level + 1),
                content: best.thought,
                confidence: best.confidence,
            });
        }

        #[derive(Deserialize)]
        struct SynthesisJson {
            answer: String,
            confidence: f32,
        }
        let synthesis: SynthesisJson = self.chat_json(
            &request.model,
            base_messages(
                request,
                similar,
                format!(
                    "Synthesize the selected Tree-of-Thoughts path into the best final operational answer. Path: {:?}. Return JSON only: answer, confidence.",
                    selected_path
                ),
            ),
            1024,
        ).await?;
        confidence = ((confidence + synthesis.confidence) / 2.0).clamp(0.0, 100.0);
        steps.push(ReasoningStep {
            label: "tot_synthesis".to_string(),
            content: synthesis.answer.clone(),
            confidence,
        });
        Ok(StrategyOutput::new(
            ReasoningStrategy::TreeOfThoughts,
            synthesis.answer,
            confidence,
            steps,
            Vec::new(),
        ))
    }

    async fn mcts_reasoning(
        &self,
        request: &ReasoningRunRequest,
        routed: &RoutedTask,
        similar: &[SimilarEpisode],
    ) -> ReasoningResult<StrategyOutput> {
        let budget = request.exploration_budget.clamp(3, 16);
        let mut tree = MctsTree::new();

        for _ in 0..budget {
            let selected = tree.select_promising();
            if tree.nodes[selected].children.is_empty() {
                let actions = self
                    .mcts_actions(request, routed, similar, tree.path(selected))
                    .await?;
                for action in actions.into_iter().take(3) {
                    tree.add_child(selected, action.thought, action.confidence);
                }
            }
            let rollout = tree.nodes[selected]
                .children
                .first()
                .copied()
                .unwrap_or(selected);
            let score = self
                .mcts_evaluate(request, similar, tree.path(rollout))
                .await
                .unwrap_or(50.0);
            tree.backpropagate(rollout, score);
        }

        let best = tree.best_child(0).unwrap_or(0);
        let best_path = tree.path(best);
        #[derive(Deserialize)]
        struct SynthesisJson {
            answer: String,
            confidence: f32,
        }
        let synthesis: SynthesisJson = self.chat_json(
            &request.model,
            base_messages(
                request,
                similar,
                format!(
                    "MCTS selected this action path: {:?}. Produce the final operational answer. Return JSON only: answer, confidence.",
                    best_path
                ),
            ),
            1024,
        ).await?;
        let steps = best_path
            .iter()
            .enumerate()
            .map(|(index, action)| ReasoningStep {
                label: format!("mcts_action_{}", index + 1),
                content: action.clone(),
                confidence: synthesis.confidence,
            })
            .collect::<Vec<_>>();
        Ok(StrategyOutput::new(
            ReasoningStrategy::MonteCarloTreeSearch,
            synthesis.answer,
            synthesis.confidence,
            steps,
            tree.trace(),
        ))
    }

    async fn adaptive_graph_of_thoughts(
        &self,
        request: &ReasoningRunRequest,
    ) -> ReasoningResult<StrategyOutput> {
        let graph = AdaptiveThoughtGraph::run(ThoughtGraphRequest {
            query: request.query.clone(),
            beam_width: 3,
            depth: request.max_depth.clamp(1, 6),
        });
        let steps = graph
            .nodes
            .iter()
            .map(|node| ReasoningStep {
                label: format!("agot:{}", node.node_id),
                content: format!("{} [{}]", node.thought, node.model_tier),
                confidence: node.confidence,
            })
            .collect();
        Ok(StrategyOutput::new(
            ReasoningStrategy::AdaptiveGraphOfThoughts,
            graph.answer,
            graph.confidence,
            steps,
            Vec::new(),
        ))
    }

    async fn neuro_symbolic_solver(
        &self,
        request: &ReasoningRunRequest,
    ) -> ReasoningResult<StrategyOutput> {
        let assertions = request
            .query
            .split([';', '\n'])
            .map(str::trim)
            .filter(|part| !part.is_empty())
            .map(ToOwned::to_owned)
            .collect::<Vec<_>>();
        let solved = NeuroSymbolicEngine::solve(SymbolicSolveRequest {
            assertions,
            domain: None,
            problem: Some(request.query.clone()),
            rules: Vec::new(),
        });
        let answer = if solved.satisfiable {
            format!(
                "Neuro-symbolic solver found a satisfiable model and plan: model={:?}; plan={:?}",
                solved.model, solved.plan
            )
        } else {
            format!(
                "Neuro-symbolic solver found a contradiction. Trace: {:?}",
                solved.proof_trace
            )
        };
        let confidence = if solved.satisfiable { 91.0 } else { 96.0 };
        Ok(StrategyOutput::new(
            ReasoningStrategy::NeuroSymbolicSolver,
            answer,
            confidence,
            solved
                .proof_trace
                .into_iter()
                .map(|content| ReasoningStep {
                    label: "symbolic_trace".to_string(),
                    content,
                    confidence,
                })
                .collect(),
            Vec::new(),
        ))
    }

    async fn mcts_actions(
        &self,
        request: &ReasoningRunRequest,
        routed: &RoutedTask,
        similar: &[SimilarEpisode],
        path: Vec<String>,
    ) -> ReasoningResult<Vec<ThoughtBranch>> {
        #[derive(Deserialize)]
        struct ActionsJson {
            actions: Vec<ThoughtBranch>,
        }
        let parsed: ActionsJson = self.chat_json(
            &request.model,
            base_messages(
                request,
                similar,
                format!(
                    "MCTS expansion. Current path: {:?}. Generate candidate next actions for {:?}. Return JSON only: actions[{{thought, score, confidence}}].",
                    path, routed.task_class
                ),
            ),
            1024,
        ).await?;
        Ok(parsed.actions)
    }

    async fn mcts_evaluate(
        &self,
        request: &ReasoningRunRequest,
        similar: &[SimilarEpisode],
        path: Vec<String>,
    ) -> ReasoningResult<f32> {
        #[derive(Deserialize)]
        struct EvalJson {
            score: f32,
        }
        let parsed: EvalJson = self.chat_json(
            &request.model,
            base_messages(
                request,
                similar,
                format!(
                    "Evaluate this proposed MCTS path for correctness, safety, and usefulness. Path: {:?}. Return JSON only: score.",
                    path
                ),
            ),
            512,
        ).await?;
        Ok(parsed.score.clamp(0.0, 100.0))
    }

    async fn critique_answer(
        &self,
        request: &ReasoningRunRequest,
        answer: &str,
        confidence: f32,
    ) -> ReasoningResult<CritiqueReport> {
        self.chat_json(
            &request.model,
            vec![
                system("You are a critic sub-agent. Find operational flaws without adding unsupported facts. Output JSON only."),
                user(format!(
                    "Request: {}\nAnswer confidence: {}\nAnswer:\n{}\nReturn JSON: critique, flaws[], confidence.",
                    request.query, confidence, answer
                )),
            ],
            1024,
        )
        .await
    }

    async fn chat_json<T: DeserializeOwned>(
        &self,
        model: &str,
        messages: Vec<SidecarMessage>,
        max_tokens: u32,
    ) -> ReasoningResult<T> {
        let raw = self
            .sidecar
            .chat(SidecarChatRequest {
                model: model.to_string(),
                provider: None,
                messages,
                temperature: 0.1,
                max_tokens,
                stream: false,
            })
            .await
            .map_err(|error| ReasoningError::Sidecar(error.to_string()))?;
        parse_json_object(&raw)
    }
}

struct StrategyOutput {
    selected_strategy: ReasoningStrategy,
    answer: String,
    confidence: f32,
    steps: Vec<ReasoningStep>,
    mcts_trace: Vec<MctsTraceNode>,
}

impl StrategyOutput {
    fn new(
        selected_strategy: ReasoningStrategy,
        answer: String,
        confidence: f32,
        steps: Vec<ReasoningStep>,
        mcts_trace: Vec<MctsTraceNode>,
    ) -> Self {
        Self {
            selected_strategy,
            answer,
            confidence: confidence.clamp(0.0, 100.0),
            steps,
            mcts_trace,
        }
    }
}

#[derive(Debug, Clone)]
struct MctsNode {
    parent: Option<usize>,
    children: Vec<usize>,
    action: String,
    visits: u32,
    value_sum: f32,
    prior: f32,
}

#[derive(Debug, Clone)]
struct MctsTree {
    nodes: Vec<MctsNode>,
}

impl MctsTree {
    fn new() -> Self {
        Self {
            nodes: vec![MctsNode {
                parent: None,
                children: Vec::new(),
                action: "root".to_string(),
                visits: 0,
                value_sum: 0.0,
                prior: 50.0,
            }],
        }
    }

    fn add_child(&mut self, parent: usize, action: String, prior: f32) -> usize {
        let id = self.nodes.len();
        self.nodes.push(MctsNode {
            parent: Some(parent),
            children: Vec::new(),
            action,
            visits: 0,
            value_sum: 0.0,
            prior: prior.clamp(0.0, 100.0),
        });
        self.nodes[parent].children.push(id);
        id
    }

    fn select_promising(&self) -> usize {
        let mut node = 0;
        loop {
            if self.nodes[node].children.is_empty() {
                return node;
            }
            node = self.nodes[node]
                .children
                .iter()
                .copied()
                .max_by(|a, b| {
                    self.uct(*a)
                        .partial_cmp(&self.uct(*b))
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
                .unwrap_or(node);
        }
    }

    fn uct(&self, id: usize) -> f32 {
        let node = &self.nodes[id];
        if node.visits == 0 {
            return f32::INFINITY;
        }
        let parent_visits = node
            .parent
            .and_then(|parent| self.nodes.get(parent))
            .map(|parent| parent.visits.max(1) as f32)
            .unwrap_or(1.0);
        let exploitation = node.value_sum / node.visits as f32;
        let exploration = (parent_visits.ln() / node.visits as f32).sqrt() * 14.0;
        exploitation + exploration + node.prior * 0.05
    }

    fn backpropagate(&mut self, mut id: usize, score: f32) {
        loop {
            let node = &mut self.nodes[id];
            node.visits = node.visits.saturating_add(1);
            node.value_sum += score.clamp(0.0, 100.0);
            if let Some(parent) = node.parent {
                id = parent;
            } else {
                break;
            }
        }
    }

    fn best_child(&self, id: usize) -> Option<usize> {
        self.nodes.get(id)?.children.iter().copied().max_by(|a, b| {
            let av = self.nodes[*a].value_sum / self.nodes[*a].visits.max(1) as f32;
            let bv = self.nodes[*b].value_sum / self.nodes[*b].visits.max(1) as f32;
            av.partial_cmp(&bv).unwrap_or(std::cmp::Ordering::Equal)
        })
    }

    fn path(&self, mut id: usize) -> Vec<String> {
        let mut out = Vec::new();
        while id != 0 {
            out.push(self.nodes[id].action.clone());
            if let Some(parent) = self.nodes[id].parent {
                id = parent;
            } else {
                break;
            }
        }
        out.reverse();
        out
    }

    fn trace(&self) -> Vec<MctsTraceNode> {
        self.nodes
            .iter()
            .enumerate()
            .map(|(id, node)| MctsTraceNode {
                node_id: id,
                parent_id: node.parent,
                action: node.action.clone(),
                visits: node.visits,
                value: if node.visits == 0 {
                    0.0
                } else {
                    node.value_sum / node.visits as f32
                },
            })
            .collect()
    }
}

fn base_messages(
    request: &ReasoningRunRequest,
    similar: &[SimilarEpisode],
    instruction: String,
) -> Vec<SidecarMessage> {
    let mut messages = vec![system("You are INDRAJALA's metacognitive reasoning engine. Output strict JSON only. Do not claim live cluster facts unless they were supplied.")];
    if let Some(context) = few_shot_context(similar) {
        messages.push(system(context));
    }
    if let Some(namespace) = &request.namespace {
        messages.push(system(format!("Default namespace context: {namespace}")));
    }
    messages.push(user(format!(
        "{}\n\nOperator request:\n{}",
        instruction, request.query
    )));
    messages
}

fn system(content: impl Into<String>) -> SidecarMessage {
    SidecarMessage {
        role: "system".to_string(),
        content: content.into(),
    }
}

fn user(content: impl Into<String>) -> SidecarMessage {
    SidecarMessage {
        role: "user".to_string(),
        content: content.into(),
    }
}

fn parse_json_object<T: DeserializeOwned>(raw: &str) -> ReasoningResult<T> {
    let trimmed = raw.trim();
    if let Ok(value) = serde_json::from_str(trimmed) {
        return Ok(value);
    }
    let start = trimmed
        .find('{')
        .ok_or_else(|| ReasoningError::Parse("missing JSON object start".to_string()))?;
    let end = trimmed
        .rfind('}')
        .ok_or_else(|| ReasoningError::Parse("missing JSON object end".to_string()))?;
    serde_json::from_str(&trimmed[start..=end])
        .map_err(|error| ReasoningError::Parse(error.to_string()))
}

fn branch_score(branch: &ThoughtBranch) -> f32 {
    branch.score.clamp(0.0, 100.0) * 0.7 + branch.confidence.clamp(0.0, 100.0) * 0.3
}

fn escalate_strategy(strategy: ReasoningStrategy) -> ReasoningStrategy {
    match strategy {
        ReasoningStrategy::Direct => ReasoningStrategy::ChainOfThought,
        ReasoningStrategy::ChainOfThought => ReasoningStrategy::TreeOfThoughts,
        ReasoningStrategy::TreeOfThoughts => ReasoningStrategy::MonteCarloTreeSearch,
        ReasoningStrategy::MonteCarloTreeSearch => ReasoningStrategy::MonteCarloTreeSearch,
        ReasoningStrategy::AdaptiveGraphOfThoughts => ReasoningStrategy::MonteCarloTreeSearch,
        ReasoningStrategy::NeuroSymbolicSolver => ReasoningStrategy::AdaptiveGraphOfThoughts,
    }
}

fn contains_any(haystack: &str, needles: &[&str]) -> bool {
    needles.iter().any(|needle| haystack.contains(needle))
}

fn default_reasoning_model() -> String {
    std::env::var("INDRAJALA_REASONING_MODEL")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_REASONING_MODEL.to_string())
}

fn default_max_depth() -> usize {
    3
}

fn default_exploration_budget() -> usize {
    8
}

fn default_use_persistent_memory() -> bool {
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::react::ReactError;
    use async_trait::async_trait;
    use std::{collections::VecDeque, sync::Arc};
    use tokio::sync::Mutex;

    #[derive(Clone)]
    struct MockSidecar {
        replies: Arc<Mutex<VecDeque<String>>>,
    }

    impl MockSidecar {
        fn new(replies: impl IntoIterator<Item = &'static str>) -> Self {
            Self {
                replies: Arc::new(Mutex::new(
                    replies.into_iter().map(str::to_string).collect(),
                )),
            }
        }
    }

    #[async_trait]
    impl LlmSidecar for MockSidecar {
        async fn chat(&self, _request: SidecarChatRequest) -> Result<String, ReactError> {
            self.replies
                .lock()
                .await
                .pop_front()
                .ok_or_else(|| ReactError::Sidecar("no reply".to_string()))
        }
    }

    #[test]
    fn router_selects_mcts_for_security_critical() {
        let routed = ReasoningRouter::route("delete secret and fix rbac privilege issue");
        assert_eq!(routed.task_class, TaskClass::SecurityCritical);
        assert_eq!(routed.strategy, ReasoningStrategy::MonteCarloTreeSearch);
    }

    #[test]
    fn router_selects_neuro_symbolic_for_formal_constraints() {
        let routed = ReasoningRouter::route("prove invariant: pod_ready; not pod_ready");
        assert_eq!(routed.task_class, TaskClass::Formalizable);
        assert_eq!(routed.strategy, ReasoningStrategy::NeuroSymbolicSolver);
    }

    #[tokio::test]
    async fn adaptive_graph_reasoning_runs_without_sidecar() {
        let engine = MetaReasoningEngine::new(Arc::new(MockSidecar::new([])));
        let result = engine
            .run(ReasoningRunRequest {
                query: "design topology for dashboard agent architecture".to_string(),
                use_persistent_memory: false,
                ..ReasoningRunRequest::new("design topology for dashboard agent architecture")
            })
            .await
            .unwrap();
        assert_eq!(
            result.selected_strategy,
            ReasoningStrategy::AdaptiveGraphOfThoughts
        );
        assert!(!result.steps.is_empty());
    }

    #[test]
    fn mcts_backpropagates_values() {
        let mut tree = MctsTree::new();
        let child = tree.add_child(0, "inspect safely".to_string(), 70.0);
        tree.backpropagate(child, 80.0);
        assert_eq!(tree.nodes[0].visits, 1);
        assert_eq!(tree.nodes[child].visits, 1);
        assert_eq!(tree.best_child(0), Some(child));
    }

    #[tokio::test]
    async fn direct_reasoning_runs() {
        let engine = MetaReasoningEngine::new(Arc::new(MockSidecar::new([
            r#"{"answer":"Use kubectl get pods first.","confidence":88}"#,
            r#"{"critique":"No flaws.","flaws":[],"confidence":87}"#,
        ])));
        let result = engine
            .run(ReasoningRunRequest {
                query: "what is indrajala?".to_string(),
                use_persistent_memory: false,
                ..ReasoningRunRequest::new("what is indrajala?")
            })
            .await
            .unwrap();
        assert_eq!(result.selected_strategy, ReasoningStrategy::Direct);
        assert!(result.confidence >= 80.0);
    }

    // ── ReasoningRouter coverage for all branches ────────────────────────────

    #[test]
    fn router_selects_tree_of_thoughts_for_remediation() {
        let routed = ReasoningRouter::route("fix the crashloop pod in production");
        assert_eq!(routed.task_class, TaskClass::Remediation);
        assert_eq!(routed.strategy, ReasoningStrategy::TreeOfThoughts);
        assert!(!routed.llm_classified);
    }

    #[test]
    fn router_selects_tree_of_thoughts_for_code_config() {
        let routed = ReasoningRouter::route("write a manifest yaml for the new service");
        assert_eq!(routed.task_class, TaskClass::CodeOrConfigChange);
        assert_eq!(routed.strategy, ReasoningStrategy::TreeOfThoughts);
    }

    #[test]
    fn router_selects_chain_of_thought_for_inspection() {
        let routed = ReasoningRouter::route("inspect pod status in namespace web");
        assert_eq!(routed.task_class, TaskClass::OperationalInspection);
        assert_eq!(routed.strategy, ReasoningStrategy::ChainOfThought);
    }

    #[test]
    fn router_selects_chain_of_thought_for_research() {
        let routed = ReasoningRouter::route("research CVE-2024-1234 benchmark impact");
        assert_eq!(routed.task_class, TaskClass::Research);
        assert_eq!(routed.strategy, ReasoningStrategy::ChainOfThought);
    }

    #[test]
    fn router_selects_adaptive_graph_for_architecture() {
        let routed = ReasoningRouter::route("design a topology for the new service architecture");
        assert_eq!(routed.task_class, TaskClass::Ambiguous);
        assert_eq!(routed.strategy, ReasoningStrategy::AdaptiveGraphOfThoughts);
    }

    #[test]
    fn router_selects_direct_for_simple_short_question() {
        let routed = ReasoningRouter::route("hello");
        assert_eq!(routed.task_class, TaskClass::SimpleQuestion);
        assert_eq!(routed.strategy, ReasoningStrategy::Direct);
    }

    #[test]
    fn router_selects_adaptive_for_long_unclassifiable_query() {
        let long = "this is a very ambiguous and unclear request that contains no specific keywords and is definitely more than twelve words long";
        let routed = ReasoningRouter::route(long);
        assert_eq!(routed.task_class, TaskClass::Ambiguous);
        assert_eq!(routed.strategy, ReasoningStrategy::AdaptiveGraphOfThoughts);
    }

    // ── escalate_strategy ────────────────────────────────────────────────────

    #[test]
    fn escalate_strategy_promotes_each_level() {
        assert_eq!(
            escalate_strategy(ReasoningStrategy::Direct),
            ReasoningStrategy::ChainOfThought
        );
        assert_eq!(
            escalate_strategy(ReasoningStrategy::ChainOfThought),
            ReasoningStrategy::TreeOfThoughts
        );
        assert_eq!(
            escalate_strategy(ReasoningStrategy::TreeOfThoughts),
            ReasoningStrategy::MonteCarloTreeSearch
        );
        assert_eq!(
            escalate_strategy(ReasoningStrategy::MonteCarloTreeSearch),
            ReasoningStrategy::MonteCarloTreeSearch
        );
        assert_eq!(
            escalate_strategy(ReasoningStrategy::AdaptiveGraphOfThoughts),
            ReasoningStrategy::MonteCarloTreeSearch
        );
        assert_eq!(
            escalate_strategy(ReasoningStrategy::NeuroSymbolicSolver),
            ReasoningStrategy::AdaptiveGraphOfThoughts
        );
    }

    // ── parse_json_object ────────────────────────────────────────────────────

    #[test]
    fn parse_json_object_strict_json() {
        let raw = r#"{"answer":"ok","confidence":90}"#;
        #[derive(serde::Deserialize)]
        #[allow(dead_code)]
        struct R {
            answer: String,
            confidence: f32,
        }
        let r: R = parse_json_object(raw).unwrap();
        assert_eq!(r.answer, "ok");
    }

    #[test]
    fn parse_json_object_embedded_json() {
        let raw = "Some preamble text here {\"answer\":\"embedded\",\"confidence\":80} trailing";
        #[derive(serde::Deserialize)]
        #[allow(dead_code)]
        struct R {
            answer: String,
            confidence: f32,
        }
        let r: R = parse_json_object(raw).unwrap();
        assert_eq!(r.answer, "embedded");
    }

    #[test]
    fn parse_json_object_returns_error_for_no_json() {
        #[derive(serde::Deserialize)]
        struct R {
            _x: u32,
        }
        assert!(parse_json_object::<R>("no json here").is_err());
    }

    // ── branch_score ─────────────────────────────────────────────────────────

    #[test]
    fn branch_score_combines_score_and_confidence() {
        let branch = ThoughtBranch {
            thought: String::new(),
            score: 80.0,
            confidence: 60.0,
        };
        let s = branch_score(&branch);
        assert!((s - (80.0 * 0.7 + 60.0 * 0.3)).abs() < 0.001);
    }

    // ── MctsTree advanced ────────────────────────────────────────────────────

    #[test]
    fn mcts_tree_select_promising_returns_leaf_with_no_children() {
        let tree = MctsTree::new();
        let leaf = tree.select_promising();
        assert_eq!(leaf, 0);
    }

    #[test]
    fn mcts_tree_path_traces_ancestor_chain() {
        let mut tree = MctsTree::new();
        let child1 = tree.add_child(0, "step1".to_string(), 50.0);
        let child2 = tree.add_child(child1, "step2".to_string(), 50.0);
        let path = tree.path(child2);
        assert_eq!(path, vec!["step1", "step2"]);
    }

    #[test]
    fn mcts_tree_trace_has_all_nodes() {
        let mut tree = MctsTree::new();
        tree.add_child(0, "a".to_string(), 70.0);
        let trace = tree.trace();
        assert_eq!(trace.len(), 2);
        assert_eq!(trace[0].node_id, 0);
        assert_eq!(trace[0].action, "root");
    }

    #[test]
    fn mcts_tree_best_child_none_when_no_children() {
        let tree = MctsTree::new();
        assert!(tree.best_child(0).is_none());
    }

    #[test]
    fn mcts_tree_uct_infinite_for_unvisited() {
        let tree = MctsTree::new();
        assert_eq!(tree.uct(0), f32::INFINITY);
    }

    // ── helper functions ─────────────────────────────────────────────────────

    #[test]
    fn contains_any_returns_correct_values() {
        assert!(contains_any("fix the pod", &["fix", "heal"]));
        assert!(!contains_any("hello world", &["fix", "heal"]));
    }

    #[test]
    fn system_and_user_helpers_set_correct_roles() {
        let s = system("sys message");
        assert_eq!(s.role, "system");
        let u = user("user message");
        assert_eq!(u.role, "user");
    }

    #[test]
    fn reasoning_run_request_new_defaults() {
        let req = ReasoningRunRequest::new("fix the pod");
        assert_eq!(req.query, "fix the pod");
        assert!(req.namespace.is_none());
        assert!(req.use_persistent_memory);
        assert!(req.max_depth > 0);
    }

    // ── MetaReasoningEngine error path ────────────────────────────────────────

    #[tokio::test]
    async fn run_rejects_empty_query() {
        let engine = MetaReasoningEngine::new(Arc::new(MockSidecar::new([])));
        let result = engine.run(ReasoningRunRequest::new("")).await;
        assert!(result.is_err());
    }
}
