use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentSkill {
    pub skill_id: String,
    pub description: String,
    pub workflow_steps: Vec<String>,
}

pub struct SkillRegistry {
    pub skills: Vec<AgentSkill>,
}

impl SkillRegistry {
    pub fn new() -> Self {
        let mut reg = Self { skills: Vec::new() };
        reg.register_default_skills();
        reg
    }

    fn register_default_skills(&mut self) {
        let key_skills = vec![
            AgentSkill {
                skill_id: "skill_page_creator".to_string(),
                description: "Creates a new brain page from a diagnostic or session conversation"
                    .to_string(),
                workflow_steps: vec![
                    "parse_input".to_string(),
                    "extract_frontmatter".to_string(),
                    "persist_page".to_string(),
                ],
            },
            AgentSkill {
                skill_id: "skill_page_updater".to_string(),
                description: "Updates an existing page with new timeline facts".to_string(),
                workflow_steps: vec![
                    "fetch_existing".to_string(),
                    "append_timeline".to_string(),
                    "recompile_truth".to_string(),
                ],
            },
            AgentSkill {
                skill_id: "skill_meeting_processor".to_string(),
                description:
                    "Processes incident post-mortems and transcripts into structured pages"
                        .to_string(),
                workflow_steps: vec![
                    "ingest_transcript".to_string(),
                    "extract_attendees".to_string(),
                    "link_incident".to_string(),
                ],
            },
            AgentSkill {
                skill_id: "skill_entity_enricher".to_string(),
                description: "Enriches service descriptors with live platform diagnostics research"
                    .to_string(),
                workflow_steps: vec![
                    "query_service".to_string(),
                    "scrape_logs".to_string(),
                    "enrich_metadata".to_string(),
                ],
            },
            AgentSkill {
                skill_id: "skill_citation_fixer".to_string(),
                description: "Validates and repairs relative internal citations across pages"
                    .to_string(),
                workflow_steps: vec![
                    "scan_links".to_string(),
                    "test_citations".to_string(),
                    "repair_links".to_string(),
                ],
            },
            AgentSkill {
                skill_id: "skill_dream_cycle".to_string(),
                description: "Nightly memory consolidation loop orchestrator".to_string(),
                workflow_steps: vec![
                    "load_unconsolidated".to_string(),
                    "compile_summaries".to_string(),
                    "prune_buffers".to_string(),
                ],
            },
            AgentSkill {
                skill_id: "skill_link_extractor".to_string(),
                description: "Re-runs regex extractor across all pages".to_string(),
                workflow_steps: vec![
                    "scan_all_pages".to_string(),
                    "extract_all_links".to_string(),
                    "reconcile_links".to_string(),
                ],
            },
            AgentSkill {
                skill_id: "skill_concept_extractor".to_string(),
                description: "Extracts higher-order GAAMA topic layers".to_string(),
                workflow_steps: vec![
                    "cluster_entities".to_string(),
                    "create_concepts".to_string(),
                ],
            },
            AgentSkill {
                skill_id: "skill_intent_surfacer".to_string(),
                description: "Calculates topology thresholds and surfaces prefrontal intents"
                    .to_string(),
                workflow_steps: vec![
                    "calculate_density".to_string(),
                    "surface_notifications".to_string(),
                ],
            },
            AgentSkill {
                skill_id: "skill_graph_health_check".to_string(),
                description: "Checks for orphan nodes, broken edges, and temporal conflicts"
                    .to_string(),
                workflow_steps: vec![
                    "scan_graph".to_string(),
                    "repair_temporal_bounds".to_string(),
                ],
            },
        ];

        self.skills = key_skills;
    }

    pub fn list_skills(&self) -> &[AgentSkill] {
        &self.skills
    }
}

impl Default for SkillRegistry {
    fn default() -> Self {
        Self::new()
    }
}
