use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::sync::{Arc, RwLock};
use tracing::info;
use uuid::Uuid;

use indrajala_storage::IndrajalaStorage;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ClusterContext {
    pub platforms: Vec<PlatformInfo>,
    pub total_nodes: u32,
    pub total_pods: u32,
    pub alerts: Vec<AlertInfo>,
    pub events: Vec<EventInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformInfo {
    pub name: String,
    pub kind: String,
    pub status: String,
    pub node_count: u32,
    pub api_url: Option<String>,
    pub error_msg: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlertInfo {
    pub severity: String,
    pub name: String,
    pub platform: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EventInfo {
    pub level: String,
    pub source: String,
    pub message: String,
}

impl ClusterContext {
    pub fn to_prompt_block(&self) -> String {
        if self.platforms.is_empty() {
            return "No Kubernetes clusters are currently connected.".to_string();
        }
        let mut block = format!(
            "LIVE STATE: {} Kubernetes platforms, {} nodes, {} alerts\n",
            self.platforms.len(),
            self.total_nodes,
            self.alerts.len()
        );
        for platform in &self.platforms {
            block.push_str(&format!(
                "  - {} [{}] {} {} nodes{}\n",
                platform.name,
                platform.kind,
                platform.status,
                platform.node_count,
                platform
                    .error_msg
                    .as_deref()
                    .map(|error| format!(" ERR:{error}"))
                    .unwrap_or_default()
            ));
        }
        block
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum Intent {
    Define,
    Diagnose,
    Remediate,
    Configure,
    Security,
    Performance,
    Predict,
    Compare,
    ListResources,
    GenerateYaml,
    CreatePlan,
    GenerateHLD,
    GenerateLLD,
    WriteScript,
    MultiCluster,
    Unknown,
}

pub fn parse_intent(question: &str) -> Intent {
    let q = question.to_lowercase();
    if q.contains("yaml") || q.contains("manifest") || q.contains("helm") {
        Intent::GenerateYaml
    } else if q.contains("hld") || q.contains("architecture") || q.contains("high level") {
        Intent::GenerateHLD
    } else if q.contains("lld") || q.contains("low level") || q.contains("detailed design") {
        Intent::GenerateLLD
    } else if q.contains("plan") || q.contains("checklist") || q.contains("steps") {
        Intent::CreatePlan
    } else if q.contains("script") || q.contains("pipeline") {
        Intent::WriteScript
    } else if q.contains("multi") && q.contains("cluster") {
        Intent::MultiCluster
    } else if q.starts_with("what") || q.starts_with("explain") || q.starts_with("describe") {
        Intent::Define
    } else if q.contains("fix")
        || q.contains("repair")
        || q.contains("remedi")
        || q.contains("heal")
    {
        Intent::Remediate
    } else if q.contains("why") || q.contains("fail") || q.contains("error") || q.contains("crash")
    {
        Intent::Diagnose
    } else if q.contains("config") || q.contains("install") || q.contains("deploy") {
        Intent::Configure
    } else if q.contains("security") || q.contains("rbac") || q.contains("policy") {
        Intent::Security
    } else if q.contains("latency") || q.contains("slow") || q.contains("performance") {
        Intent::Performance
    } else if q.contains("predict") || q.contains("forecast") || q.contains("trend") {
        Intent::Predict
    } else if q.contains("compare") || q.contains(" vs ") {
        Intent::Compare
    } else if q.contains("list") || q.contains("show") {
        Intent::ListResources
    } else {
        Intent::Unknown
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OracleQuery {
    pub id: Uuid,
    pub question: String,
    pub context: Option<String>,
    pub platform: Option<String>,
    pub lang: Option<String>,
}

impl OracleQuery {
    pub fn new(question: &str) -> Self {
        Self {
            id: Uuid::new_v4(),
            question: question.to_string(),
            context: None,
            platform: None,
            lang: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub doc_id: String,
    pub title: String,
    pub score: f64,
    pub snippet: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OracleResponse {
    pub query_id: Uuid,
    pub intent: Intent,
    pub answer: String,
    pub confidence: f64,
    pub hits: Vec<SearchHit>,
    pub suggested_commands: Vec<String>,
    pub sources: Vec<String>,
    pub answered_at: chrono::DateTime<Utc>,
    pub engine_used: String,
    pub suggestions: Vec<String>,
    pub wisdom: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderSlot {
    pub id: String,
    pub provider: String,
    pub label: String,
    pub masked_key: String,
    pub endpoint: Option<String>,
    pub model: Option<String>,
    pub priority: usize,
    pub primary: bool,
}

pub struct OracleEngine {
    cluster_ctx: Arc<RwLock<ClusterContext>>,
    _storage: Arc<IndrajalaStorage>,
}

impl OracleEngine {
    pub fn new(storage: Arc<IndrajalaStorage>) -> Arc<Self> {
        info!("NARADA Oracle compatibility layer active; BrainCore is the only AI provider");
        Arc::new(Self {
            cluster_ctx: Arc::new(RwLock::new(ClusterContext::default())),
            _storage: storage,
        })
    }

    pub fn update_cluster_context(&self, ctx: ClusterContext) {
        if let Ok(mut guard) = self.cluster_ctx.write() {
            *guard = ctx;
        }
    }

    pub async fn answer(&self, query: OracleQuery) -> OracleResponse {
        let intent = parse_intent(&query.question);
        let context = self
            .cluster_ctx
            .read()
            .map(|guard| guard.clone())
            .unwrap_or_default();
        let answer = local_answer(&query.question, &intent, &context);
        OracleResponse {
            query_id: query.id,
            intent,
            answer,
            confidence: 0.72,
            hits: Vec::new(),
            suggested_commands: suggested_commands(&context),
            sources: vec![
                "BrainCore proxy".to_string(),
                "Local Kubernetes runtime context".to_string(),
            ],
            answered_at: Utc::now(),
            engine_used: "braincore-local-compat".to_string(),
            suggestions: vec![
                "Open the BrainCore panel for model status.".to_string(),
                "Upload runbooks into Training & Knowledge for stronger RAG answers.".to_string(),
            ],
            wisdom: Some("Local knowledge stays inside the cluster.".to_string()),
        }
    }

    pub fn set_api_key(&self, _key: String) {}

    pub fn clear_api_key(&self) {}

    pub fn clear_provider_key(&self, _provider: &str) {}

    pub fn clear_all_provider_keys(&self) {}

    pub fn add_provider_slot(
        &self,
        _key: String,
        _label: Option<String>,
        _primary: bool,
    ) -> Result<ProviderSlot, String> {
        Ok(self.braincore_slot())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn add_provider_slot_with_config(
        &self,
        _provider: Option<String>,
        _key: String,
        _label: Option<String>,
        _primary: bool,
        _endpoint: Option<String>,
        _model: Option<String>,
        _api_version: Option<String>,
    ) -> Result<ProviderSlot, String> {
        Ok(self.braincore_slot())
    }

    pub fn set_primary_slot(&self, slot_id: &str) -> bool {
        slot_id == "braincore"
    }

    pub fn remove_provider_slot(&self, slot_id: &str) -> bool {
        slot_id == "braincore"
    }

    pub fn get_provider_slots(&self) -> Vec<ProviderSlot> {
        vec![self.braincore_slot()]
    }

    pub fn fallback_slot_capacity(&self) -> usize {
        1
    }

    pub fn remaining_provider_slot_capacity(&self) -> usize {
        0
    }

    pub fn has_api_key(&self) -> bool {
        true
    }

    pub fn has_provider(&self, provider: &str) -> bool {
        provider.eq_ignore_ascii_case("braincore")
    }

    pub fn get_active_providers(&self) -> Vec<(String, String)> {
        vec![("braincore".to_string(), "local cluster service".to_string())]
    }

    pub fn provider_name(&self) -> String {
        "braincore".to_string()
    }

    fn braincore_slot(&self) -> ProviderSlot {
        ProviderSlot {
            id: "braincore".to_string(),
            provider: "braincore".to_string(),
            label: "BrainCore local AI".to_string(),
            masked_key: "kubernetes-secret".to_string(),
            endpoint: std::env::var("BRAINCORE_URL").ok(),
            model: Some("gemma-2-2b-it-Q4_K_M.gguf".to_string()),
            priority: 1,
            primary: true,
        }
    }
}

fn local_answer(question: &str, intent: &Intent, context: &ClusterContext) -> String {
    let cluster_summary = context.to_prompt_block();
    match intent {
        Intent::GenerateYaml => format!(
            "BrainCore is the primary generator for manifest-level answers. Current context:\n\n{cluster_summary}\n\nAsk through the BrainCore panel or /api/v1/oracle/ask for RAG-backed YAML generation. Question: {question}"
        ),
        Intent::Diagnose | Intent::Remediate | Intent::Performance | Intent::Predict => format!(
            "I see the local Kubernetes context and will keep analysis inside the cluster. Current context:\n\n{cluster_summary}\n\nFor a full RAG-backed diagnosis, route this request through BrainCore. Question: {question}"
        ),
        _ => format!(
            "BrainCore local AI is enabled for INDRAJALA. Current context:\n\n{cluster_summary}\n\nQuestion: {question}"
        ),
    }
}

fn suggested_commands(context: &ClusterContext) -> Vec<String> {
    if context.platforms.is_empty() {
        return vec!["indrajala scan kubernetes --kubeconfig ./cluster.kubeconfig".to_string()];
    }
    context
        .platforms
        .iter()
        .take(3)
        .map(|platform| format!("kubectl get nodes --context {}", platform.name))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;

    fn sample_context() -> ClusterContext {
        ClusterContext {
            platforms: vec![
                PlatformInfo {
                    name: "prod-eks".to_string(),
                    kind: "eks".to_string(),
                    status: "connected".to_string(),
                    node_count: 8,
                    api_url: Some("https://eks.example".to_string()),
                    error_msg: None,
                },
                PlatformInfo {
                    name: "edge-ocp".to_string(),
                    kind: "openshift".to_string(),
                    status: "degraded".to_string(),
                    node_count: 3,
                    api_url: None,
                    error_msg: Some("api timeout".to_string()),
                },
            ],
            total_nodes: 11,
            total_pods: 240,
            alerts: vec![AlertInfo {
                severity: "critical".to_string(),
                name: "NodePressure".to_string(),
                platform: "edge-ocp".to_string(),
                message: "memory pressure".to_string(),
            }],
            events: vec![EventInfo {
                level: "warn".to_string(),
                source: "scheduler".to_string(),
                message: "pending pods".to_string(),
            }],
        }
    }

    #[test]
    fn intent_parser_covers_all_local_routing_branches() {
        let cases = [
            ("generate a helm yaml", Intent::GenerateYaml),
            ("draw high level architecture", Intent::GenerateHLD),
            ("write detailed design lld", Intent::GenerateLLD),
            ("make a checklist plan", Intent::CreatePlan),
            ("write a pipeline script", Intent::WriteScript),
            ("multi cluster failover", Intent::MultiCluster),
            ("what is a deployment", Intent::Define),
            ("why did pod crash", Intent::Diagnose),
            ("fix failed rollout", Intent::Remediate),
            ("install ingress controller", Intent::Configure),
            ("security rbac policy", Intent::Security),
            ("latency performance slow", Intent::Performance),
            ("predict capacity trend", Intent::Predict),
            ("compare eks vs aks", Intent::Compare),
            ("show pods", Intent::ListResources),
            ("namaste", Intent::Unknown),
        ];

        for (question, expected) in cases {
            assert_eq!(parse_intent(question), expected, "{question}");
        }
    }

    #[test]
    fn cluster_context_and_command_suggestions_are_deterministic() {
        let empty = ClusterContext::default();
        assert_eq!(
            empty.to_prompt_block(),
            "No Kubernetes clusters are currently connected."
        );
        assert_eq!(
            suggested_commands(&empty),
            vec!["indrajala scan kubernetes --kubeconfig ./cluster.kubeconfig"]
        );

        let context = sample_context();
        let prompt = context.to_prompt_block();
        assert!(prompt.contains("2 Kubernetes platforms"));
        assert!(prompt.contains("edge-ocp [openshift] degraded 3 nodes ERR:api timeout"));
        assert_eq!(
            suggested_commands(&context),
            vec![
                "kubectl get nodes --context prod-eks",
                "kubectl get nodes --context edge-ocp"
            ]
        );
    }

    #[tokio::test]
    async fn oracle_engine_is_local_first_and_provider_slots_are_braincore_backed() {
        let storage = Arc::new(indrajala_storage::IndrajalaStorage::new_temp().unwrap());
        let engine = OracleEngine::new(storage);
        engine.update_cluster_context(sample_context());

        let response = engine
            .answer(OracleQuery::new("why is the rollout failing"))
            .await;
        assert_eq!(response.intent, Intent::Diagnose);
        assert!(response.answer.contains("local Kubernetes context"));
        assert_eq!(response.engine_used, "braincore-local-compat");
        assert_eq!(response.suggested_commands.len(), 2);
        assert!(response
            .sources
            .iter()
            .any(|source| source == "BrainCore proxy"));

        assert!(engine.has_api_key());
        assert!(engine.has_provider("BRAINCORE"));
        assert!(!engine.has_provider("openai"));
        assert_eq!(engine.provider_name(), "braincore");
        assert_eq!(engine.fallback_slot_capacity(), 1);
        assert_eq!(engine.remaining_provider_slot_capacity(), 0);
        assert!(engine.set_primary_slot("braincore"));
        assert!(!engine.set_primary_slot("external"));
        assert!(engine.remove_provider_slot("braincore"));
        assert!(!engine.remove_provider_slot("external"));

        let slots = engine.get_provider_slots();
        assert_eq!(slots.len(), 1);
        assert_eq!(slots[0].id, "braincore");
        assert!(slots[0].primary);
        assert_eq!(
            engine.get_active_providers(),
            vec![("braincore".to_string(), "local cluster service".to_string())]
        );
        assert_eq!(
            engine
                .add_provider_slot("ignored".to_string(), None, true)
                .unwrap()
                .provider,
            "braincore"
        );
        assert_eq!(
            engine
                .add_provider_slot_with_config(
                    Some("ignored".to_string()),
                    "ignored".to_string(),
                    None,
                    false,
                    None,
                    None,
                    None,
                )
                .unwrap()
                .id,
            "braincore"
        );
    }
}
