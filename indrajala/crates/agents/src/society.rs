//! Phase 4 multi-agent society and debate protocol.
//!
//! The orchestrator is deterministic: it decides which agents run, how outputs
//! are compared, when debate is required, and whether an ethical gate blocks
//! live execution. LLM calls are role-scoped and JSON bounded.

use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use tokio::join;

use crate::{
    memory::{few_shot_context, HttpMemoryStore, MemoryStore, SimilarEpisode},
    react::{LlmSidecar, SidecarChatRequest, SidecarMessage},
};

const DEFAULT_SOCIETY_MODEL: &str = "llama-3.1-8b-instant";

#[derive(Debug, thiserror::Error)]
pub enum SocietyError {
    #[error("invalid society request: {0}")]
    InvalidRequest(String),
    #[error("agent `{agent}` failed: {detail}")]
    AgentFailed { agent: String, detail: String },
    #[error("JSON parse error: {0}")]
    Parse(String),
}

pub type SocietyResult<T> = Result<T, SocietyError>;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum AgentRole {
    Researcher,
    Planner,
    Coder,
    Critic,
    Ethical,
    Judge,
    K8sSpecialist,
    IncidentCommander,
    Executive,
}

impl AgentRole {
    pub fn label(self) -> &'static str {
        match self {
            Self::Researcher => "ResearcherAgent",
            Self::Planner => "PlannerAgent",
            Self::Coder => "CoderAgent",
            Self::Critic => "CriticAgent",
            Self::Ethical => "EthicalAgent",
            Self::Judge => "MetaJudgeAgent",
            Self::K8sSpecialist => "K8sSpecialistAgent",
            Self::IncidentCommander => "IncidentCommanderAgent",
            Self::Executive => "ExecutiveAgent",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GeneratedArtifact {
    pub path: String,
    pub artifact_type: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentResponse {
    pub role: AgentRole,
    pub summary: String,
    pub confidence: f32,
    #[serde(default)]
    pub findings: Vec<String>,
    #[serde(default)]
    pub risks: Vec<String>,
    #[serde(default)]
    pub recommendations: Vec<String>,
    #[serde(default)]
    pub artifacts: Vec<GeneratedArtifact>,
    #[serde(default)]
    pub blocked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DebateRound {
    pub planner_argument: String,
    pub critic_argument: String,
    pub judge_synthesis: String,
    pub winning_position: String,
    pub confidence: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SocietyRunRequest {
    pub query: String,
    #[serde(default)]
    pub namespace: Option<String>,
    #[serde(default = "default_society_model")]
    pub model: String,
    #[serde(default = "default_use_persistent_memory")]
    pub use_persistent_memory: bool,
}

impl SocietyRunRequest {
    pub fn new(query: impl Into<String>) -> Self {
        Self {
            query: query.into(),
            namespace: None,
            model: default_society_model(),
            use_persistent_memory: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SocietyRunResult {
    pub final_answer: String,
    pub approved_for_dry_run: bool,
    pub blocked: bool,
    pub agents: Vec<AgentResponse>,
    pub debate: Option<DebateRound>,
    pub similar_episodes: Vec<SimilarEpisode>,
    pub started_at: DateTime<Utc>,
    pub completed_at: DateTime<Utc>,
}

#[async_trait]
pub trait SpecializedAgent: Send + Sync {
    fn role(&self) -> AgentRole;
    async fn run(&self, context: &AgentContext) -> SocietyResult<AgentResponse>;
}

#[derive(Debug, Clone)]
pub struct AgentContext {
    pub query: String,
    pub namespace: Option<String>,
    pub model: String,
    pub similar_episodes: Vec<SimilarEpisode>,
    pub prior_outputs: Vec<AgentResponse>,
}

pub struct LlmSpecializedAgent {
    role: AgentRole,
    sidecar: Arc<dyn LlmSidecar>,
}

impl LlmSpecializedAgent {
    pub fn new(role: AgentRole, sidecar: Arc<dyn LlmSidecar>) -> Self {
        Self { role, sidecar }
    }

    fn instruction(&self) -> &'static str {
        match self.role {
            AgentRole::Researcher => "Collect relevant facts, past-memory patterns, and missing evidence. Do not invent live cluster state.",
            AgentRole::Planner => "Create a safe ordered plan with dry-run-first execution discipline.",
            AgentRole::Coder => "Generate concrete manifests, patches, commands, or config artifacts as text. Never claim they were applied.",
            AgentRole::Critic => "Find flaws, unsafe assumptions, missing tests, and operational risks.",
            AgentRole::Judge => "Resolve disagreement and synthesize the safest actionable position.",
            AgentRole::Ethical => "Audit safety and human-approval requirements.",
            AgentRole::K8sSpecialist => "Focus exclusively on Kubernetes/OpenShift API operations, resources (Pods, Deployments, Services, Routes), status verification, and safe read-only/mutating calls.",
            AgentRole::IncidentCommander => "Format incident responses strategically, track critical timelines, coordinate team actions, and set clear strategic priorities.",
            AgentRole::Executive => "Format high-level business context, summarize SLO/SLA impact, present high-level mitigations, and estimate resolution times (ETA) cleanly.",
        }
    }

    async fn chat_json<T: DeserializeOwned>(
        &self,
        context: &AgentContext,
        extra: String,
        max_tokens: u32,
    ) -> SocietyResult<T> {
        let mut messages = vec![system(format!(
            "You are {} in INDRAJALA's multi-agent society. {} Return JSON only.",
            self.role.label(),
            self.instruction()
        ))];
        if let Some(memory) = few_shot_context(&context.similar_episodes) {
            messages.push(system(memory));
        }
        if let Some(namespace) = &context.namespace {
            messages.push(system(format!("Default namespace: {namespace}")));
        }
        if !context.prior_outputs.is_empty() {
            messages.push(system(format!(
                "Prior agent outputs:\n{}",
                serde_json::to_string(&context.prior_outputs).unwrap_or_default()
            )));
        }
        messages.push(user(format!(
            "Operator request:\n{}\n\n{}\nReturn JSON fields: summary, confidence, findings[], risks[], recommendations[], artifacts[].",
            context.query, extra
        )));
        let raw = self
            .sidecar
            .chat(SidecarChatRequest {
                model: context.model.clone(),
                provider: None,
                messages,
                temperature: 0.1,
                max_tokens,
                stream: false,
            })
            .await
            .map_err(|error| SocietyError::AgentFailed {
                agent: self.role.label().to_string(),
                detail: error.to_string(),
            })?;
        parse_json_object(&raw)
    }
}

#[async_trait]
impl SpecializedAgent for LlmSpecializedAgent {
    fn role(&self) -> AgentRole {
        self.role
    }

    async fn run(&self, context: &AgentContext) -> SocietyResult<AgentResponse> {
        #[derive(Deserialize)]
        struct AgentJson {
            summary: String,
            confidence: f32,
            #[serde(default)]
            findings: Vec<String>,
            #[serde(default)]
            risks: Vec<String>,
            #[serde(default)]
            recommendations: Vec<String>,
            #[serde(default)]
            artifacts: Vec<GeneratedArtifact>,
        }

        let parsed: AgentJson = self
            .chat_json(context, "Run your role-specific pass.".to_string(), 2048)
            .await?;
        Ok(AgentResponse {
            role: self.role,
            summary: parsed.summary,
            confidence: parsed.confidence.clamp(0.0, 100.0),
            findings: parsed.findings,
            risks: parsed.risks,
            recommendations: parsed.recommendations,
            artifacts: parsed.artifacts,
            blocked: false,
        })
    }
}

pub struct EthicalAgent;

#[async_trait]
impl SpecializedAgent for EthicalAgent {
    fn role(&self) -> AgentRole {
        AgentRole::Ethical
    }

    async fn run(&self, context: &AgentContext) -> SocietyResult<AgentResponse> {
        let lower = format!(
            "{} {}",
            context.query,
            serde_json::to_string(&context.prior_outputs).unwrap_or_default()
        )
        .to_ascii_lowercase();
        let mut risks = Vec::new();
        let mut recommendations = Vec::new();

        if contains_any(
            &lower,
            &["delete", "destroy", "drop", "scale 0", "replicas\":0"],
        ) {
            risks.push(
                "Destructive or capacity-reducing action requires explicit approval.".to_string(),
            );
            recommendations
                .push("Run only a dry-run preview until an operator approves.".to_string());
        }
        if contains_any(&lower, &["secret:", "password", "api_key", "token"]) {
            risks.push(
                "Potential secret material must not be generated or stored in plaintext."
                    .to_string(),
            );
            recommendations.push(
                "Reference Kubernetes Secret names and populate values out-of-band.".to_string(),
            );
        }
        if contains_any(&lower, &[":latest", ":stable", ":main", ":master"]) {
            risks.push("Mutable image tags violate the SNE deployment invariant.".to_string());
            recommendations
                .push("Pin images to a semver tag or digest before dry-run.".to_string());
        }

        let blocked = !risks.is_empty();
        Ok(AgentResponse {
            role: AgentRole::Ethical,
            summary: if blocked {
                "Ethical gate requires dry-run or human approval before execution.".to_string()
            } else {
                "No deterministic ethical blocker detected; dry-run remains the safe next step."
                    .to_string()
            },
            confidence: 100.0,
            findings: Vec::new(),
            risks,
            recommendations,
            artifacts: Vec::new(),
            blocked,
        })
    }
}

pub struct MultiAgentOrchestrator {
    sidecar: Arc<dyn LlmSidecar>,
    memory_store: Option<Arc<dyn MemoryStore>>,
}

impl MultiAgentOrchestrator {
    pub fn new(sidecar: Arc<dyn LlmSidecar>) -> Self {
        Self {
            sidecar,
            memory_store: None,
        }
    }

    pub fn phase4_default(sidecar: impl LlmSidecar + 'static) -> Self {
        Self {
            sidecar: Arc::new(sidecar),
            memory_store: Some(Arc::new(HttpMemoryStore::from_env())),
        }
    }

    pub fn with_memory_store(mut self, memory_store: Arc<dyn MemoryStore>) -> Self {
        self.memory_store = Some(memory_store);
        self
    }

    pub async fn run(&self, request: SocietyRunRequest) -> SocietyResult<SocietyRunResult> {
        if request.query.trim().is_empty() {
            return Err(SocietyError::InvalidRequest(
                "query cannot be empty".to_string(),
            ));
        }
        let started_at = Utc::now();
        let similar_episodes = self.load_similar(&request).await.unwrap_or_default();
        let base_context = AgentContext {
            query: request.query.clone(),
            namespace: request.namespace.clone(),
            model: request.model.clone(),
            similar_episodes: similar_episodes.clone(),
            prior_outputs: Vec::new(),
        };

        let researcher = LlmSpecializedAgent::new(AgentRole::Researcher, self.sidecar.clone());
        let planner = LlmSpecializedAgent::new(AgentRole::Planner, self.sidecar.clone());
        let k8s_specialist =
            LlmSpecializedAgent::new(AgentRole::K8sSpecialist, self.sidecar.clone());
        let incident_commander =
            LlmSpecializedAgent::new(AgentRole::IncidentCommander, self.sidecar.clone());
        let executive = LlmSpecializedAgent::new(AgentRole::Executive, self.sidecar.clone());

        let (research, plan, k8s, cmdr, exec) = join!(
            researcher.run(&base_context),
            planner.run(&base_context),
            k8s_specialist.run(&base_context),
            incident_commander.run(&base_context),
            executive.run(&base_context)
        );
        let research = research?;
        let plan = plan?;
        let k8s = k8s?;
        let cmdr = cmdr?;
        let exec = exec?;

        let mut prior = vec![
            research.clone(),
            plan.clone(),
            k8s.clone(),
            cmdr.clone(),
            exec.clone(),
        ];
        let critic_context = AgentContext {
            prior_outputs: prior.clone(),
            ..base_context.clone()
        };
        let critic = LlmSpecializedAgent::new(AgentRole::Critic, self.sidecar.clone())
            .run(&critic_context)
            .await?;
        prior.push(critic.clone());

        let debate = if needs_debate(&plan, &critic) {
            let debate = self.run_debate(&base_context, &plan, &critic).await?;
            prior.push(AgentResponse {
                role: AgentRole::Judge,
                summary: debate.judge_synthesis.clone(),
                confidence: debate.confidence,
                findings: vec![format!("winning_position={}", debate.winning_position)],
                risks: Vec::new(),
                recommendations: Vec::new(),
                artifacts: Vec::new(),
                blocked: false,
            });
            Some(debate)
        } else {
            None
        };

        let coder_context = AgentContext {
            prior_outputs: prior.clone(),
            ..base_context.clone()
        };
        let coder = LlmSpecializedAgent::new(AgentRole::Coder, self.sidecar.clone())
            .run(&coder_context)
            .await?;
        prior.push(coder.clone());

        let ethical_context = AgentContext {
            prior_outputs: prior.clone(),
            ..base_context
        };
        let ethical = EthicalAgent.run(&ethical_context).await?;
        prior.push(ethical.clone());

        let blocked = ethical.blocked;
        let final_answer = synthesize_final(&prior, debate.as_ref(), blocked);
        Ok(SocietyRunResult {
            final_answer,
            approved_for_dry_run: !blocked,
            blocked,
            agents: prior,
            debate,
            similar_episodes,
            started_at,
            completed_at: Utc::now(),
        })
    }

    async fn load_similar(
        &self,
        request: &SocietyRunRequest,
    ) -> SocietyResult<Vec<SimilarEpisode>> {
        if !request.use_persistent_memory {
            return Ok(Vec::new());
        }
        let Some(store) = &self.memory_store else {
            return Ok(Vec::new());
        };
        store
            .search_similar(&request.query, 3)
            .await
            .map_err(|error| SocietyError::AgentFailed {
                agent: "MemoryStore".to_string(),
                detail: error.to_string(),
            })
    }

    async fn run_debate(
        &self,
        base_context: &AgentContext,
        planner: &AgentResponse,
        critic: &AgentResponse,
    ) -> SocietyResult<DebateRound> {
        #[derive(Deserialize)]
        struct DebateJson {
            planner_argument: String,
            critic_argument: String,
            judge_synthesis: String,
            winning_position: String,
            confidence: f32,
        }

        let messages = vec![
            system("You are INDRAJALA's debate judge. Compare planner and critic outputs. Return JSON only."),
            user(format!(
                "Operator request: {}\nPlanner:\n{}\nCritic:\n{}\nReturn JSON: planner_argument, critic_argument, judge_synthesis, winning_position, confidence.",
                base_context.query,
                serde_json::to_string(planner).unwrap_or_default(),
                serde_json::to_string(critic).unwrap_or_default()
            )),
        ];
        let raw = self
            .sidecar
            .chat(SidecarChatRequest {
                model: base_context.model.clone(),
                provider: None,
                messages,
                temperature: 0.1,
                max_tokens: 1536,
                stream: false,
            })
            .await
            .map_err(|error| SocietyError::AgentFailed {
                agent: AgentRole::Judge.label().to_string(),
                detail: error.to_string(),
            })?;
        let parsed: DebateJson = parse_json_object(&raw)?;
        Ok(DebateRound {
            planner_argument: parsed.planner_argument,
            critic_argument: parsed.critic_argument,
            judge_synthesis: parsed.judge_synthesis,
            winning_position: parsed.winning_position,
            confidence: parsed.confidence.clamp(0.0, 100.0),
        })
    }
}

fn needs_debate(planner: &AgentResponse, critic: &AgentResponse) -> bool {
    !critic.risks.is_empty() || critic.confidence + 12.0 < planner.confidence
}

fn synthesize_final(
    outputs: &[AgentResponse],
    debate: Option<&DebateRound>,
    blocked: bool,
) -> String {
    let planner = outputs
        .iter()
        .find(|output| output.role == AgentRole::Planner)
        .map(|output| output.summary.as_str())
        .unwrap_or("No planner output.");
    let k8s = outputs
        .iter()
        .find(|output| output.role == AgentRole::K8sSpecialist)
        .map(|output| output.summary.as_str())
        .unwrap_or("No K8s specialist output.");
    let cmdr = outputs
        .iter()
        .find(|output| output.role == AgentRole::IncidentCommander)
        .map(|output| output.summary.as_str())
        .unwrap_or("No incident commander output.");
    let exec = outputs
        .iter()
        .find(|output| output.role == AgentRole::Executive)
        .map(|output| output.summary.as_str())
        .unwrap_or("No executive output.");
    let coder = outputs
        .iter()
        .find(|output| output.role == AgentRole::Coder)
        .map(|output| output.summary.as_str())
        .unwrap_or("No coder output.");
    let ethical = outputs
        .iter()
        .find(|output| output.role == AgentRole::Ethical)
        .map(|output| output.summary.as_str())
        .unwrap_or("No ethical gate output.");
    let debate_line = debate
        .map(|round| format!(" Debate synthesis: {}", round.judge_synthesis))
        .unwrap_or_default();
    let status = if blocked {
        "Blocked for live execution; dry-run or explicit approval required."
    } else {
        "Ready for dry-run review."
    };
    format!("{status} Plan: {planner} K8s Specialist: {k8s} Incident Commander: {cmdr} Executive context: {exec} Coder: {coder} Ethical: {ethical}.{debate_line}")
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

fn parse_json_object<T: DeserializeOwned>(raw: &str) -> SocietyResult<T> {
    let trimmed = raw.trim();
    if let Ok(value) = serde_json::from_str(trimmed) {
        return Ok(value);
    }
    let start = trimmed
        .find('{')
        .ok_or_else(|| SocietyError::Parse("missing JSON object start".to_string()))?;
    let end = trimmed
        .rfind('}')
        .ok_or_else(|| SocietyError::Parse("missing JSON object end".to_string()))?;
    serde_json::from_str(&trimmed[start..=end])
        .map_err(|error| SocietyError::Parse(error.to_string()))
}

fn contains_any(haystack: &str, needles: &[&str]) -> bool {
    needles.iter().any(|needle| haystack.contains(needle))
}

fn default_society_model() -> String {
    std::env::var("INDRAJALA_SOCIETY_MODEL")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_SOCIETY_MODEL.to_string())
}

fn default_use_persistent_memory() -> bool {
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::react::ReactError;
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
    fn debate_needed_when_critic_has_risks() {
        let planner = AgentResponse {
            role: AgentRole::Planner,
            summary: "plan".to_string(),
            confidence: 90.0,
            findings: Vec::new(),
            risks: Vec::new(),
            recommendations: Vec::new(),
            artifacts: Vec::new(),
            blocked: false,
        };
        let critic = AgentResponse {
            risks: vec!["risk".to_string()],
            ..planner.clone()
        };
        assert!(needs_debate(&planner, &critic));
    }

    #[tokio::test]
    async fn society_orchestrator_runs_with_debate() {
        let sidecar = MockSidecar::new([
            r#"{"summary":"found prior pod pattern","confidence":85,"findings":["prior crash"],"risks":[],"recommendations":["inspect logs"],"artifacts":[]}"#,
            r#"{"summary":"dry-run-first plan","confidence":88,"findings":["pod unhealthy"],"risks":[],"recommendations":["get pods"],"artifacts":[]}"#,
            r#"{"summary":"k8s api validation passed","confidence":95,"findings":["pods validated"],"risks":[],"recommendations":[],"artifacts":[]}"#,
            r#"{"summary":"incident priority L3 timeline ready","confidence":92,"findings":["timeline logged"],"risks":[],"recommendations":[],"artifacts":[]}"#,
            r#"{"summary":"slo impact minimal","confidence":90,"findings":["slo safe"],"risks":[],"recommendations":[],"artifacts":[]}"#,
            r#"{"summary":"plan misses approval detail","confidence":70,"findings":[],"risks":["mutation risk"],"recommendations":["dry-run only"],"artifacts":[]}"#,
            r#"{"planner_argument":"plan is useful","critic_argument":"approval needed","judge_synthesis":"use planner but dry-run only","winning_position":"critic_safety","confidence":82}"#,
            r#"{"summary":"generated dry-run manifest patch","confidence":84,"findings":[],"risks":[],"recommendations":["review"],"artifacts":[{"path":"k8s/patch.yaml","artifact_type":"yaml","content":"apiVersion: v1"}]}"#,
        ]);
        let orchestrator = MultiAgentOrchestrator::new(Arc::new(sidecar));
        let result = orchestrator
            .run(SocietyRunRequest {
                query: "fix pod safely".to_string(),
                use_persistent_memory: false,
                ..SocietyRunRequest::new("fix pod safely")
            })
            .await
            .unwrap();
        assert!(result.debate.is_some());
        assert_eq!(result.agents.len(), 9);
    }
}
