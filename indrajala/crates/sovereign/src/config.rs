use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SovereignConfig {
    pub enabled: bool,
    pub self_evolution: SelfEvolutionConfig,
    pub skills: SkillsConfig,
    pub internet_learning: InternetLearningConfig,
    pub model_routing: ModelRoutingConfig,
    pub self_training: SelfTrainingConfig,
    pub self_modification: SelfModificationConfig,
    pub verification: VerificationConfig,
    pub healing: HealingConfig,
    pub concepts: ConceptsConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelfEvolutionConfig {
    pub sage_memory_enabled: bool,
    pub experience_graph_enabled: bool,
    pub cranimem_gating_enabled: bool,
    pub utility_threshold: f64,
    pub episodic_buffer_size: usize,
    pub sophia_identity_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SkillsConfig {
    pub skill_library_path: String,
    pub memento_skills_enabled: bool,
    pub skill_rl_enabled: bool,
    pub corpus2skill_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InternetLearningConfig {
    pub autonomous_fetch_enabled: bool,
    pub allowed_domains: Vec<String>,
    pub max_fetch_per_hour: usize,
    pub distill_skills: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelRoutingConfig {
    pub rl_router_enabled: bool,
    pub conductor_enabled: bool,
    pub free_tier_priority: bool,
    pub cost_budget_daily: f64,
    pub providers: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelfTrainingConfig {
    pub seal_enabled: bool,
    pub lora_rank: u32,
    pub consolidation_schedule: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelfModificationConfig {
    pub enabled: bool,
    pub max_variants: usize,
    pub benchmark_suite: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerificationConfig {
    pub multi_agent_enabled: bool,
    pub sandbox_test_enabled: bool,
    pub chaos_verify_enabled: bool,
    pub min_verification_agents: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealingConfig {
    pub continuous_daemon_enabled: bool,
    pub poll_interval_seconds: u64,
    pub prediction_threshold: f64,
    pub max_concurrent_healings: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConceptsConfig {
    pub gaama_extraction_enabled: bool,
    pub extraction_schedule: String,
    pub cognifold_intent_surfacing_enabled: bool,
    pub cluster_density_threshold: usize,
    pub surface_check_interval_minutes: u64,
}

impl Default for SovereignConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            self_evolution: SelfEvolutionConfig {
                sage_memory_enabled: true,
                experience_graph_enabled: true,
                cranimem_gating_enabled: true,
                utility_threshold: 0.6,
                episodic_buffer_size: 1000,
                sophia_identity_enabled: true,
            },
            skills: SkillsConfig {
                skill_library_path: "/var/lib/indrajala/brain/skills".to_string(),
                memento_skills_enabled: true,
                skill_rl_enabled: true,
                corpus2skill_enabled: true,
            },
            internet_learning: InternetLearningConfig {
                autonomous_fetch_enabled: true,
                allowed_domains: vec![
                    "*.kubernetes.io".to_string(),
                    "*.openshift.com".to_string(),
                    "*.redhat.com".to_string(),
                    "stackoverflow.com".to_string(),
                    "github.com".to_string(),
                    "*.cncf.io".to_string(),
                ],
                max_fetch_per_hour: 100,
                distill_skills: true,
            },
            model_routing: ModelRoutingConfig {
                rl_router_enabled: true,
                conductor_enabled: true,
                free_tier_priority: true,
                cost_budget_daily: 0.50,
                providers: vec![
                    "groq".to_string(),
                    "cerebras".to_string(),
                    "sambanova".to_string(),
                    "gemini".to_string(),
                    "deepseek".to_string(),
                    "openrouter".to_string(),
                ],
            },
            self_training: SelfTrainingConfig {
                seal_enabled: false,
                lora_rank: 16,
                consolidation_schedule: "0 3 * * *".to_string(),
            },
            self_modification: SelfModificationConfig {
                enabled: false,
                max_variants: 100,
                benchmark_suite: vec![
                    "healing_success_rate".to_string(),
                    "diagnosis_accuracy".to_string(),
                    "mttr".to_string(),
                ],
            },
            verification: VerificationConfig {
                multi_agent_enabled: true,
                sandbox_test_enabled: true,
                chaos_verify_enabled: true,
                min_verification_agents: 2,
            },
            healing: HealingConfig {
                continuous_daemon_enabled: true,
                poll_interval_seconds: 5,
                prediction_threshold: 0.85,
                max_concurrent_healings: 3,
            },
            concepts: ConceptsConfig {
                gaama_extraction_enabled: true,
                extraction_schedule: "0 2 * * *".to_string(),
                cognifold_intent_surfacing_enabled: true,
                cluster_density_threshold: 15,
                surface_check_interval_minutes: 30,
            },
        }
    }
}
