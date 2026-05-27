use axum::{
    extract::DefaultBodyLimit,
    routing::{any, delete, get, post, put},
    Router,
};
use std::sync::Arc;
use tower_http::services::{ServeDir, ServeFile};

use crate::handlers::{
    admin, ai_engine, auth, backend, braincore_proxy, documentation, healing, oracle, platforms,
    prompt_api, rag, safety, sandbox, system, terminal_ops, thin_handlers, tools, v2_ops, wasm,
};
use crate::AppState;
use crate::{gateway, graphql};

fn auth_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/challenge", get(auth::challenge_handler))
        .route("/verify", post(auth::auth_handler))
        .route("/login", post(auth::login_handler))
        .route("/logout", post(auth::logout_handler))
        .route("/me", get(auth::me_handler))
        .route("/change-password", post(auth::change_password_handler))
        .route(
            "/request-password-reset",
            post(auth::request_password_reset_handler),
        )
        .route("/reset-password", post(auth::reset_password_handler))
}

fn oracle_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/ask", post(oracle::oracle_handler))
        .route("/set-key", post(oracle::set_key_handler))
        .route("/status", get(oracle::ai_status_handler))
}

fn rag_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/documents/upload", post(rag::post_document_upload_handler))
        .route("/documents/index", post(rag::post_documents_index_handler))
        .route("/runbooks/search", get(rag::get_runbooks_search_handler))
        .route("/runbooks", post(rag::post_runbook_create_handler))
        .route(
            "/runbooks/{runbook_id}",
            put(rag::patch_runbook_update_handler).patch(rag::patch_runbook_update_handler),
        )
}

fn prompt_api_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/ai/respond", post(prompt_api::ai_respond_handler))
        .route("/ai/stream", post(prompt_api::ai_stream_handler))
        .route("/ai/feedback", post(prompt_api::ai_feedback_handler))
        .route(
            "/conversations/{conversation_id}",
            get(prompt_api::get_conversation_handler),
        )
        .route(
            "/messages/{message_id}",
            get(prompt_api::get_message_handler),
        )
        .route(
            "/incidents/investigate",
            post(prompt_api::investigate_incident_handler),
        )
        .route(
            "/incidents/{incident_id}/timeline",
            post(prompt_api::incident_timeline_handler),
        )
        .route(
            "/incidents/{incident_id}/rca-draft",
            post(prompt_api::incident_rca_draft_handler),
        )
        .route(
            "/incidents/{incident_id}/runbook-candidate",
            post(prompt_api::incident_runbook_candidate_handler),
        )
        .route(
            "/incidents/{incident_id}/verify-recovery",
            post(prompt_api::incident_verify_recovery_handler),
        )
        .route("/agents", get(prompt_api::list_agents_handler))
        .route("/tools", get(prompt_api::list_tools_handler))
        .route("/tools/simulate", post(prompt_api::simulate_tool_handler))
        .route("/tools/execute", post(prompt_api::execute_tool_handler))
        .route(
            "/agent-runs/{run_id}",
            get(prompt_api::get_agent_run_handler),
        )
        .route(
            "/agent-runs/{run_id}/trace",
            get(prompt_api::get_agent_run_trace_handler),
        )
        .route(
            "/approvals/pending",
            get(prompt_api::list_pending_approvals_handler),
        )
        .route(
            "/approvals/{approval_id}/approve",
            post(prompt_api::approve_approval_handler),
        )
        .route(
            "/approvals/{approval_id}/reject",
            post(prompt_api::reject_approval_handler),
        )
        .route(
            "/memory/user/{user_id}",
            get(prompt_api::get_user_memory_handler).patch(prompt_api::patch_user_memory_handler),
        )
        .route(
            "/memory/service/{service_name}",
            get(prompt_api::get_service_memory_handler),
        )
        .route(
            "/memory/learning-candidates",
            post(prompt_api::create_learning_candidate_handler),
        )
        .route(
            "/memory/learning-candidates/{id}/approve",
            post(prompt_api::approve_learning_candidate_handler),
        )
}

fn tool_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/kubectl/list", post(tools::kubectl_list_handler))
        .route("/kubectl/get", post(tools::kubectl_get_handler))
        .route("/kubectl/logs", post(tools::kubectl_logs_handler))
        .route("/kubectl/apply", post(tools::kubectl_apply_handler))
        .route("/kubectl/delete", post(tools::kubectl_delete_handler))
        .route("/kubectl/scale", post(tools::kubectl_scale_handler))
        .route("/kubectl/exec", post(tools::kubectl_exec_handler))
        .route(
            "/diagnostics/collect",
            post(tools::collect_diagnostics_handler),
        )
        .route("/ssh/exec", post(tools::ssh_exec_handler))
        .route("/audit", get(tools::tool_audit_handler))
        .route("/endpoint/probe", post(tools::endpoint_probe_handler))
        .route("/certs/scan", post(tools::cert_scan_handler))
        .route("/cost/advisor", post(tools::cost_advisor_handler))
        .route("/security/scan", post(tools::security_scan_handler))
        .route("/security/drift", post(tools::security_drift_handler))
        .route("/anomaly/predict", post(tools::anomaly_predict_handler))
        .route("/metrics/usage", post(tools::metrics_usage_handler))
        .route("/docs/generate", post(tools::gen_docs_handler))
        .route("/audit/production", post(tools::production_audit_handler))
        .route("/healing/patch", post(tools::healing_patch_handler))
}

fn platform_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route(
            "/platforms",
            get(platforms::platforms_handler).post(platforms::connect_platform_handler),
        )
        .route(
            "/platforms/{id}",
            delete(platforms::delete_platform_handler),
        )
        .route(
            "/platforms/{id}/dashboard",
            get(platforms::platform_dashboard_handler),
        )
        .route(
            "/platforms/{id}/sync",
            post(platforms::sync_platform_handler),
        )
}

fn documentation_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route(
            "/docs/generate",
            post(documentation::generate_document_handler),
        )
        .route(
            "/docs/generate-from-chat",
            post(documentation::generate_from_chat_handler),
        )
        .route("/docs/import", post(documentation::import_document_handler))
        // Browser multipart upload + regenerate. Body limit raised to 48 MiB
        // for real document uploads (axum's default is 2 MiB).
        .route(
            "/docs/upload-and-regenerate",
            post(documentation::upload_and_regenerate_handler)
                .layer(DefaultBodyLimit::max(48 * 1024 * 1024)),
        )
        // Path-based regenerate, kept for the ReAct agent and internal callers.
        .route(
            "/docs/regenerate",
            post(documentation::regenerate_document_handler),
        )
        .route("/docs/export", post(documentation::export_document_handler))
        .route(
            "/docs/templates",
            get(documentation::list_templates_handler),
        )
        .route("/docs/history", get(documentation::history_handler))
        .route(
            "/docs/{id}/download",
            get(documentation::download_document_handler),
        )
        .route("/docs/{id}", delete(documentation::delete_document_handler))
        .route(
            "/diagrams/render",
            post(documentation::render_diagram_handler),
        )
}

fn healing_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route(
            "/healing/plans",
            get(healing::list_healing_plans_handler).post(healing::create_healing_plan_handler),
        )
        .route(
            "/healing/plans/{id}/approve",
            post(healing::approve_healing_plan_handler),
        )
        .route(
            "/healing/plans/{id}/execute",
            post(healing::execute_healing_plan_handler),
        )
        .route(
            "/healing/executions",
            get(healing::list_healing_executions_handler),
        )
}

fn admin_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route(
            "/admin/users",
            get(admin::list_users_handler).post(admin::create_user_handler),
        )
        .route(
            "/admin/users/{id}",
            put(admin::update_user_handler).delete(admin::delete_user_handler),
        )
        .route(
            "/admin/security",
            get(admin::get_security_handler).put(admin::set_security_handler),
        )
        .route("/admin/audit", get(admin::get_audit_handler))
        .route("/admin/ai/keys", post(admin::admin_set_key_handler))
        .route(
            "/admin/ai/keys/{provider}",
            delete(admin::admin_clear_provider_handler),
        )
        .route(
            "/admin/ai/slots/{id}",
            delete(admin::admin_clear_provider_slot_handler),
        )
        .route(
            "/admin/ai/slots/{id}/primary",
            post(admin::admin_set_primary_provider_slot_handler),
        )
        .route("/admin/ai/providers", get(admin::get_providers_handler))
        .route(
            "/admin/terminal/exec",
            post(admin::admin_terminal_exec_handler),
        )
}

fn scim_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route(
            "/Users",
            get(backend::scim_list_users_handler).post(backend::scim_create_user_handler),
        )
        .route(
            "/Users/{id}",
            get(backend::scim_get_user_handler)
                .put(backend::scim_replace_user_handler)
                .patch(backend::scim_patch_user_handler)
                .delete(backend::scim_delete_user_handler),
        )
        .route(
            "/Groups",
            get(backend::scim_list_groups_handler).post(backend::scim_create_group_handler),
        )
        .route(
            "/Groups/{id}",
            get(backend::scim_get_group_handler)
                .patch(backend::scim_patch_group_handler)
                .delete(backend::scim_delete_group_handler),
        )
}

fn backend_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/backend/capabilities", get(backend::capabilities_handler))
        .route("/workspaces", get(backend::list_workspaces_handler))
        .route(
            "/workspaces/{id}/policy",
            get(backend::get_workspace_policy_handler)
                .put(backend::update_workspace_policy_handler),
        )
        .route(
            "/approvals",
            get(backend::list_approvals_handler).post(backend::create_approval_handler),
        )
        .route(
            "/approvals/{id}/respond",
            post(backend::respond_approval_handler),
        )
        .route(
            "/approvals/{id}/impact",
            get(backend::get_approval_impact_handler),
        )
        .route(
            "/agentic/approval",
            post(backend::create_agentic_approval_handler),
        )
        .route(
            "/jobs",
            get(backend::list_jobs_handler).post(backend::create_job_handler),
        )
        .route("/jobs/dead-letter", get(backend::dead_letter_jobs_handler))
        .route("/jobs/{id}/start", post(backend::start_job_handler))
        .route("/jobs/{id}/complete", post(backend::complete_job_handler))
        .route("/jobs/{id}/fail", post(backend::fail_job_handler))
        .route(
            "/backups",
            get(backend::list_backups_handler).post(backend::create_backup_handler),
        )
        .route("/restores", post(backend::create_restore_handler))
        .route(
            "/scans",
            get(backend::list_scans_handler).post(backend::create_scan_handler),
        )
        .route(
            "/vulnerabilities",
            get(backend::list_vulnerabilities_handler),
        )
        .route(
            "/knowledge/nodes",
            get(backend::list_knowledge_nodes_handler).post(backend::create_knowledge_node_handler),
        )
        .route("/knowledge/search", get(backend::search_knowledge_handler))
        .route(
            "/webhooks",
            get(backend::list_webhooks_handler).post(backend::create_webhook_handler),
        )
        .route("/webhooks/{id}/test", post(backend::test_webhook_handler))
        .route(
            "/incoming-webhooks/{id}",
            post(backend::incoming_webhook_handler),
        )
        .route(
            "/plugins",
            get(backend::list_plugins_handler).post(backend::create_plugin_handler),
        )
        .route(
            "/secrets/rotations",
            get(backend::list_secret_rotations_handler)
                .post(backend::create_secret_rotation_handler),
        )
        .route(
            "/prerequisites",
            get(backend::prerequisite_catalog_handler).post(backend::ensure_prerequisites_handler),
        )
        .route(
            "/prerequisites/runtime",
            get(backend::runtime_prerequisite_catalog_handler)
                .post(backend::ensure_runtime_prerequisites_handler),
        )
        .route(
            "/prerequisites/runtime/bundle-plan",
            post(backend::runtime_prerequisite_bundle_plan_handler),
        )
        .route(
            "/prerequisites/ensure",
            post(backend::ensure_prerequisite_handler),
        )
        .route(
            "/stack/updates",
            get(backend::list_stack_updates_handler).post(backend::check_stack_updates_handler),
        )
        .route(
            "/plans",
            get(backend::list_execution_plans_handler).post(backend::create_execution_plan_handler),
        )
        .route(
            "/exports",
            get(backend::list_exports_handler).post(backend::create_export_handler),
        )
        .route(
            "/terraform/runs",
            get(backend::list_terraform_runs_handler).post(backend::run_terraform_handler),
        )
        .route(
            "/ansible/executions",
            get(backend::list_ansible_executions_handler).post(backend::run_ansible_handler),
        )
        .route(
            "/gitops/syncs",
            get(backend::list_gitops_syncs_handler).post(backend::run_gitops_sync_handler),
        )
        .route(
            "/plugins/executions",
            get(backend::list_plugin_executions_handler),
        )
        .route("/plugins/{id}/invoke", post(backend::invoke_plugin_handler))
        .route(
            "/scim/reconciliations",
            get(backend::list_scim_reconciliations_handler).post(backend::reconcile_scim_handler),
        )
        .route(
            "/platform-discoveries",
            get(backend::list_platform_discoveries_handler)
                .post(backend::discover_platform_handler),
        )
        .route(
            "/notifications/channels",
            get(backend::list_notification_channels_handler)
                .post(backend::create_notification_channel_handler),
        )
        .route(
            "/notifications/approvals",
            get(backend::list_approval_notifications_handler),
        )
        .route("/configs/generate", post(backend::generate_config_handler))
        .route(
            "/dashboards/generate",
            post(backend::generate_dashboard_handler),
        )
        .route(
            "/rollback/revisions",
            get(backend::list_rollback_revisions_handler)
                .post(backend::create_rollback_revision_handler),
        )
        .route(
            "/workloads/restarts",
            get(backend::list_workload_restarts_handler)
                .post(backend::create_workload_restart_handler),
        )
        .route("/sla", get(backend::list_sla_handler))
        .route("/costs", get(backend::list_costs_handler))
        .route(
            "/scim/v2/Users",
            get(backend::scim_list_users_handler).post(backend::scim_create_user_handler),
        )
        .route(
            "/scim/v2/Users/{id}",
            get(backend::scim_get_user_handler)
                .put(backend::scim_replace_user_handler)
                .patch(backend::scim_patch_user_handler)
                .delete(backend::scim_delete_user_handler),
        )
        .route(
            "/scim/v2/Groups",
            get(backend::scim_list_groups_handler).post(backend::scim_create_group_handler),
        )
        .route(
            "/scim/v2/Groups/{id}",
            get(backend::scim_get_group_handler)
                .patch(backend::scim_patch_group_handler)
                .delete(backend::scim_delete_group_handler),
        )
}

fn gateway_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/gateway/routes", get(gateway::list_routes_handler))
        .route("/gateway/{route}", any(gateway::proxy_root_handler))
        .route("/gateway/{route}/{*path}", any(gateway::proxy_path_handler))
}

fn ai_engine_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/api/config", get(ai_engine::get_config_handler))
        .route("/api/config/models", post(ai_engine::update_models_handler))
        .route(
            "/api/config/platform",
            post(ai_engine::update_platform_handler),
        )
        .route(
            "/api/config/platform-model",
            post(ai_engine::set_platform_model_handler),
        )
        .route("/api/providers", get(ai_engine::provider_statuses_handler))
        .route(
            "/api/providers/{provider}/key",
            post(ai_engine::set_provider_key_handler),
        )
        .route(
            "/api/providers/{provider}/test",
            post(ai_engine::test_provider_handler),
        )
        .route("/api/run", post(ai_engine::run_pipeline_handler))
        .route(
            "/api/run/{job_id}/status",
            get(ai_engine::run_status_handler),
        )
        .route(
            "/api/engines/status",
            get(ai_engine::engines_status_handler),
        )
        .route(
            "/api/neural/react",
            post(ai_engine::run_neural_react_handler),
        )
        .route(
            "/api/neural/reason",
            post(ai_engine::run_neural_reason_handler),
        )
        .route(
            "/api/neural/society",
            post(ai_engine::run_neural_society_handler),
        )
        .route(
            "/api/neural/self-heal",
            post(ai_engine::run_neural_self_heal_handler),
        )
        .route(
            "/api/neural/self-heal/k8s-remediation",
            post(ai_engine::post_k8s_remediation_handler),
        )
        .route(
            "/api/neural/dashboard-patch",
            post(ai_engine::review_dashboard_patch_handler),
        )
        .route(
            "/api/neural/self-modification/review",
            post(ai_engine::review_engine_modification_handler),
        )
        .route(
            "/api/neural/research",
            post(ai_engine::run_neural_research_handler),
        )
        .route(
            "/api/neural/training/curate",
            post(ai_engine::curate_neural_training_handler),
        )
        .route(
            "/api/neural/training/prompt/optimize",
            post(ai_engine::optimize_neural_prompt_handler),
        )
        .route(
            "/api/neural/mcp/manifest",
            get(ai_engine::neural_mcp_manifest_handler),
        )
        .route(
            "/api/neural/mcp/rpc",
            post(ai_engine::neural_mcp_rpc_handler),
        )
        .route(
            "/api/neural/a2a/envelope",
            post(ai_engine::neural_a2a_envelope_handler),
        )
        .route(
            "/api/neural/a2a/agent-card",
            get(ai_engine::neural_a2a_agent_card_handler),
        )
        .route(
            "/api/neural/consciousness/event",
            post(ai_engine::neural_consciousness_event_handler),
        )
        .route(
            "/api/neural/consciousness/morning-brief",
            post(ai_engine::neural_morning_brief_handler),
        )
        .route(
            "/api/neural/megatron/verify",
            post(ai_engine::megatron_verify_handler),
        )
        .route(
            "/api/neural/megatron/symbolic",
            post(ai_engine::megatron_symbolic_handler),
        )
        .route(
            "/api/neural/megatron/thought-graph",
            post(ai_engine::megatron_thought_graph_handler),
        )
        .route(
            "/api/neural/megatron/self-improvement",
            post(ai_engine::megatron_self_improvement_handler),
        )
        .route(
            "/api/neural/megatron/security",
            post(ai_engine::megatron_security_handler),
        )
        .route(
            "/api/neural/megatron/stabilize",
            post(ai_engine::megatron_stabilize_handler),
        )
        .route(
            "/api/neural/megatron/federated",
            post(ai_engine::megatron_federated_handler),
        )
        .route(
            "/api/neural/megatron/defense",
            post(ai_engine::megatron_defense_handler),
        )
        .route(
            "/api/neural/megatron/browser-intelligence",
            post(ai_engine::megatron_browser_intelligence_handler),
        )
        .route(
            "/api/neural/megatron/governance",
            post(ai_engine::megatron_governance_handler),
        )
        .route(
            "/api/neural/megatron/status",
            get(ai_engine::megatron_integration_status_handler),
        )
        .route(
            "/api/v1/ai-engine/config",
            get(ai_engine::get_config_handler),
        )
        .route(
            "/api/v1/ai-engine/config/models",
            post(ai_engine::update_models_handler),
        )
        .route(
            "/api/v1/ai-engine/config/platform",
            post(ai_engine::update_platform_handler),
        )
        .route(
            "/api/v1/ai-engine/config/platform-model",
            post(ai_engine::set_platform_model_handler),
        )
        .route(
            "/api/v1/ai-engine/providers",
            get(ai_engine::provider_statuses_handler),
        )
        .route(
            "/api/v1/ai-engine/providers/{provider}/key",
            post(ai_engine::set_provider_key_handler),
        )
        .route(
            "/api/v1/ai-engine/providers/{provider}/test",
            post(ai_engine::test_provider_handler),
        )
        .route(
            "/api/v1/ai-engine/run",
            post(ai_engine::run_pipeline_handler),
        )
        .route(
            "/api/v1/ai-engine/run/{job_id}/status",
            get(ai_engine::run_status_handler),
        )
        .route(
            "/api/v1/ai-engine/engines/status",
            get(ai_engine::engines_status_handler),
        )
        .route(
            "/api/v1/neural/react",
            post(ai_engine::run_neural_react_handler),
        )
        .route(
            "/api/v1/neural/reason",
            post(ai_engine::run_neural_reason_handler),
        )
        .route(
            "/api/v1/neural/society",
            post(ai_engine::run_neural_society_handler),
        )
        .route(
            "/api/v1/neural/self-heal",
            post(ai_engine::run_neural_self_heal_handler),
        )
        .route(
            "/api/v1/neural/self-heal/k8s-remediation",
            post(ai_engine::post_k8s_remediation_handler),
        )
        .route(
            "/api/v1/neural/dashboard-patch",
            post(ai_engine::review_dashboard_patch_handler),
        )
        .route(
            "/api/v1/neural/self-modification/review",
            post(ai_engine::review_engine_modification_handler),
        )
        .route(
            "/api/v1/neural/research",
            post(ai_engine::run_neural_research_handler),
        )
        .route(
            "/api/v1/neural/training/curate",
            post(ai_engine::curate_neural_training_handler),
        )
        .route(
            "/api/v1/neural/training/prompt/optimize",
            post(ai_engine::optimize_neural_prompt_handler),
        )
        .route(
            "/api/v1/neural/mcp/manifest",
            get(ai_engine::neural_mcp_manifest_handler),
        )
        .route(
            "/api/v1/neural/mcp/rpc",
            post(ai_engine::neural_mcp_rpc_handler),
        )
        .route(
            "/api/v1/neural/a2a/envelope",
            post(ai_engine::neural_a2a_envelope_handler),
        )
        .route(
            "/api/v1/neural/a2a/agent-card",
            get(ai_engine::neural_a2a_agent_card_handler),
        )
        .route(
            "/api/v1/neural/consciousness/event",
            post(ai_engine::neural_consciousness_event_handler),
        )
        .route(
            "/api/v1/neural/consciousness/morning-brief",
            post(ai_engine::neural_morning_brief_handler),
        )
        .route(
            "/api/v1/neural/megatron/verify",
            post(ai_engine::megatron_verify_handler),
        )
        .route(
            "/api/v1/neural/megatron/symbolic",
            post(ai_engine::megatron_symbolic_handler),
        )
        .route(
            "/api/v1/neural/megatron/thought-graph",
            post(ai_engine::megatron_thought_graph_handler),
        )
        .route(
            "/api/v1/neural/megatron/self-improvement",
            post(ai_engine::megatron_self_improvement_handler),
        )
        .route(
            "/api/v1/neural/megatron/security",
            post(ai_engine::megatron_security_handler),
        )
        .route(
            "/api/v1/neural/megatron/stabilize",
            post(ai_engine::megatron_stabilize_handler),
        )
        .route(
            "/api/v1/neural/megatron/federated",
            post(ai_engine::megatron_federated_handler),
        )
        .route(
            "/api/v1/neural/megatron/defense",
            post(ai_engine::megatron_defense_handler),
        )
        .route(
            "/api/v1/neural/megatron/browser-intelligence",
            post(ai_engine::megatron_browser_intelligence_handler),
        )
        .route(
            "/api/v1/neural/megatron/governance",
            post(ai_engine::megatron_governance_handler),
        )
        .route(
            "/api/v1/neural/megatron/status",
            get(ai_engine::megatron_integration_status_handler),
        )
        .route(
            "/api/v1/user/preferences",
            get(ai_engine::get_user_preferences_handler)
                .post(ai_engine::post_user_preferences_handler),
        )
        .route(
            "/api/v1/user/feedback",
            post(ai_engine::post_user_feedback_handler),
        )
}

fn terminal_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route(
            "/terminal/sessions",
            post(terminal_ops::create_terminal_session_handler),
        )
        .route(
            "/terminal/sessions/{id}",
            delete(terminal_ops::close_terminal_session_handler),
        )
        .route(
            "/terminal/sessions/{id}/replay",
            get(terminal_ops::replay_terminal_session_handler),
        )
        .route("/terminal/ws/{id}", get(terminal_ops::terminal_ws_handler))
        .route(
            "/hardening/run",
            post(terminal_ops::launch_hardening_run_handler),
        )
        .route(
            "/hardening/runs/{run_id}/steps",
            get(terminal_ops::hardening_run_sse_handler),
        )
        .route(
            "/ssh/connections",
            get(terminal_ops::list_ssh_handler).post(terminal_ops::create_ssh_handler),
        )
        .route(
            "/ssh/connections/{id}",
            delete(terminal_ops::delete_ssh_handler),
        )
        .route(
            "/ssh/connections/{id}/test",
            post(terminal_ops::test_ssh_handler),
        )
        .route(
            "/hardening/profiles",
            get(terminal_ops::list_profiles_handler).post(terminal_ops::upload_profile_handler),
        )
        .route("/narada/intent", post(terminal_ops::narada_intent_handler))
        .route("/terminal/reports", get(terminal_ops::list_reports_handler))
        .route(
            "/terminal/reports/generate",
            post(terminal_ops::generate_report_handler),
        )
        .route(
            "/terminal/reports/{id}/download",
            get(terminal_ops::download_report_handler),
        )
        .route(
            "/terminal/reports/{id}/share",
            post(terminal_ops::share_report_handler),
        )
        .route(
            "/terminal/reports/share/{token}",
            get(terminal_ops::download_report_share_handler),
        )
        .route(
            "/terminal/evidence",
            get(terminal_ops::list_evidence_handler),
        )
        .route(
            "/terminal/evidence/screenshot",
            post(terminal_ops::evidence_screenshot_handler),
        )
}

fn sandbox_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/pipeline", post(sandbox::sandbox_pipeline_handler))
        .route("/health", get(sandbox::sandbox_health_handler))
}

fn orphan_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route(
            "/orchestrate",
            post(thin_handlers::run_orchestration_handler),
        )
        .route("/knowledge/crawl", post(thin_handlers::crawl_handler))
        .route("/rag/search", post(thin_handlers::search_handler))
        .route("/automation/jobs", get(thin_handlers::jobs_handler))
        .route("/diagnostics/collect", post(thin_handlers::collect_handler))
        .route("/installer/status", get(thin_handlers::status_handler))
        .route(
            "/registry/plugins",
            get(thin_handlers::list_plugins_handler),
        )
        .route("/resilience/chaos", get(thin_handlers::chaos_handler))
}

fn safety_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/safety/evaluate", post(safety::evaluate_policy))
        .route("/safety/redact", post(safety::redact_secrets))
        .route("/safety/classify", post(safety::classify_risk))
        .route("/safety/audit", post(safety::list_audit_logs))
}

fn v2_ops_routes() -> Router<Arc<AppState>> {
    Router::new()
        .route("/signals/ingest", post(v2_ops::ingest_signal_handler))
        .route(
            "/boards",
            get(v2_ops::list_boards_handler).post(v2_ops::create_board_handler),
        )
        .route(
            "/cards",
            get(v2_ops::list_cards_handler).post(v2_ops::create_card_handler),
        )
        .route(
            "/cards/{card_id}",
            get(v2_ops::get_card_handler).patch(v2_ops::update_card_handler),
        )
        .route(
            "/cards/{card_id}/timeline",
            get(v2_ops::card_timeline_handler),
        )
}

pub fn build_routes(state: Arc<AppState>) -> Router {
    let dist = "ui/dist";
    let spa_fallback = format!("{}/index.html", dist);

    Router::new()
        .route("/health", get(system::health_handler))
        .route("/ws", get(system::ws_handler))
        .route("/api/v1/ws/live", get(system::ws_handler))
        .route("/classic", get(system::classic_handler))
        .route(
            "/assets/vendor/mermaid.min.js",
            get(system::mermaid_asset_handler),
        )
        .route(
            "/assets/vendor/three.min.js",
            get(system::three_asset_handler),
        )
        .route("/api/v1/predict/{platform}", get(oracle::predict_handler))
        .route("/api/v1/events", get(system::events_handler))
        .route(
            "/api/v1/metrics/runtime",
            get(system::runtime_metrics_handler),
        )
        .route(
            "/api/v1/system/connectivity",
            get(system::connectivity_handler),
        )
        .route(
            "/api/v1/hardware/inventory",
            get(system::hardware_inventory_handler),
        )
        .route(
            "/api/v1/grpc/descriptor",
            get(system::grpc_descriptor_handler),
        )
        .route("/api/v1/graphql", post(graphql::graphql_handler))
        .merge(ai_engine_routes())
        .merge(v2_ops_routes())
        .route(
            "/api/v1/graphql/playground",
            get(graphql::playground_handler),
        )
        .nest("/scim/v2", scim_routes())
        .nest("/api/v1/auth", auth_routes())
        .nest(
            "/api/v1/braincore",
            braincore_proxy::braincore_proxy_router(),
        )
        .nest("/api/braincore", braincore_proxy::braincore_proxy_router())
        .nest("/api/v1/oracle", oracle_routes())
        .nest("/api/v1", prompt_api_routes())
        .nest("/api/v1", rag_routes())
        .nest("/api/v1", documentation_routes())
        .nest("/api/v1", platform_routes())
        .nest("/api/v1", healing_routes())
        .nest("/api/v1", admin_routes())
        .nest("/api/v1", gateway_routes())
        .nest("/api/v1", backend_routes())
        .nest("/api/v1", terminal_routes())
        .nest("/api/v1/tools", tool_routes())
        .nest("/api/v1/sandbox", sandbox_routes())
        .nest("/api/v1/orphan", orphan_routes())
        .nest("/api/v1", safety_routes())
        .nest("/api/v2", v2_ops_routes())
        .route("/analytics.wasm", get(wasm::wasm_handler))
        .route("/analytics.js", get(wasm::wasm_js_handler))
        .fallback_service(ServeDir::new(dist).not_found_service(ServeFile::new(spa_fallback)))
        .with_state(state)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::{to_bytes, Body},
        http::{header, Method, Request, StatusCode},
    };
    use chrono::{Duration, Utc};
    use indrajala_agents::indrajala::InferenceAppState;
    use indrajala_core::{
        AiMode, IdempotencyStore, IndrajalaConfig, PrerequisiteManager, RuntimeMetrics,
        VersionUpdateManager,
    };
    use indrajala_evidence::{EvidenceCollector, EvidenceStore};
    use indrajala_hardening::HardeningProfileRegistry;
    use indrajala_healing::HealingExecutor;
    use indrajala_narada::NaradaEngine;
    use indrajala_narada_local::NaradaLocalAdapter;
    use indrajala_oracle::OracleEngine;
    use indrajala_reporting::{ReportDispatcher, ReportStore, ReportTemplate};
    use indrajala_security::{AuthManager, MasterKey};
    use indrajala_storage::IndrajalaStorage;
    use indrajala_terminal::{InMemoryBackupStore, SessionManager, SshConnectionStore};
    use serde_json::{json, Value};
    use tokio::sync::{broadcast, RwLock};
    use tower::ServiceExt;

    use crate::backend::BackendControlPlane;
    use crate::models::{AppState, IndrajalaUser, SecuritySettings, SessionInfo, UserRole};
    use crate::terminal_subsystem::TerminalSubsystem;

    fn temp_root() -> std::path::PathBuf {
        std::env::temp_dir().join(format!("indrajala-web-routes-{}", uuid::Uuid::new_v4()))
    }

    fn test_state() -> Arc<AppState> {
        let root = temp_root();
        std::fs::create_dir_all(&root).expect("test root");
        let storage = Arc::new(IndrajalaStorage::new_temp().expect("temp storage"));
        let mut config = IndrajalaConfig::default();
        config.storage.sqlite_path = root.join("state.sqlite3");
        config.storage.lmdb_path = root.join("lmdb");
        let config = Arc::new(config);
        let auth_manager = Arc::new(AuthManager::new(
            Arc::new(MasterKey::generate(1).expect("master key")),
            5,
            3600,
        ));
        let narada = Arc::new(NaradaEngine::new(storage.clone()));
        let oracle = OracleEngine::new(storage.clone());
        let (event_bus, _) = broadcast::channel(16);
        let evidence_store = Arc::new(EvidenceStore::new(storage.clone()));
        let report_store = Arc::new(
            ReportStore::new(storage.clone(), root.join("reports")).expect("report store"),
        );
        let terminal = Arc::new(TerminalSubsystem {
            ssh_store: Arc::new(SshConnectionStore::new(storage.clone())),
            session_manager: Arc::new(SessionManager::new()),
            backup_store: Arc::new(InMemoryBackupStore::new()),
            hardening_registry: Arc::new(HardeningProfileRegistry::new()),
            evidence_store: evidence_store.clone(),
            evidence_collector: Arc::new(EvidenceCollector::new(evidence_store)),
            report_store,
            report_dispatcher: Arc::new(ReportDispatcher::new()),
            report_template: Arc::new(ReportTemplate::default()),
            narada_local: Arc::new(NaradaLocalAdapter::from_env()),
            idempotency: Arc::new(IdempotencyStore::default()),
            ai_mode: AiMode::Local,
        });

        let mut users = std::collections::HashMap::new();
        users.insert(
            "super-user".to_string(),
            IndrajalaUser {
                id: "super-user".to_string(),
                username: "root".to_string(),
                password_hash: crate::models::hash_password("Root!2026"),
                role: UserRole::SuperAdmin,
                email: Some("root@example.test".to_string()),
                display_name: Some("Root".to_string()),
                created_at: Utc::now().to_rfc3339(),
                active: true,
                last_login: None,
                force_password_change: false,
                password_reset_token: None,
                password_reset_expires_at: None,
            },
        );

        let mut sessions = std::collections::HashMap::new();
        for (token, role) in [
            ("viewer-token", UserRole::Viewer),
            ("admin-token", UserRole::Admin),
            ("super-token", UserRole::SuperAdmin),
        ] {
            sessions.insert(
                token.to_string(),
                SessionInfo {
                    user_id: token.to_string(),
                    username: token.trim_end_matches("-token").to_string(),
                    role,
                    expires_at: Utc::now() + Duration::minutes(30),
                },
            );
        }

        Arc::new(AppState {
            config,
            storage,
            auth_manager,
            narada,
            oracle,
            event_bus,
            platforms: Arc::new(RwLock::new(Default::default())),
            platform_sync_tasks: Arc::new(RwLock::new(Default::default())),
            users: Arc::new(RwLock::new(users)),
            sessions: Arc::new(RwLock::new(sessions)),
            security: Arc::new(RwLock::new(SecuritySettings::default())),
            audit: Arc::new(RwLock::new(Vec::new())),
            runtime_events: Arc::new(RwLock::new(Vec::new())),
            healing_executor: Arc::new(HealingExecutor::default()),
            healing_plans: Arc::new(RwLock::new(Default::default())),
            healing_executions: Arc::new(RwLock::new(Vec::new())),
            backend: Arc::new(RwLock::new(BackendControlPlane::default())),
            prerequisites: Arc::new(PrerequisiteManager::new(root.join("prerequisites"))),
            version_updates: Arc::new(VersionUpdateManager::new()),
            metrics: Arc::new(RuntimeMetrics::new()),
            ai_engine: Arc::new(InferenceAppState::from_env()),
            terminal,
            conversations: Arc::new(RwLock::new(Default::default())),
            messages: Arc::new(RwLock::new(Default::default())),
            agent_runs: Arc::new(RwLock::new(Default::default())),
            user_memory_store: Arc::new(indrajala_memory::UserMemoryStore::new()),
            service_memory_store: Arc::new(indrajala_memory::ServiceMemoryStore::new()),
            decision_memory_store: Arc::new(indrajala_memory::DecisionMemoryStore::new()),
            learning_candidate_store: Arc::new(indrajala_memory::LearningCandidateStore::new()),
            feedback_memory_store: Arc::new(indrajala_memory::FeedbackMemoryStore::new()),
            document_memory_store: Arc::new(indrajala_memory::DocumentMemoryStore::new()),
            runbook_memory_store: Arc::new(indrajala_memory::RunbookMemoryStore::new()),
            incident_memory_store: Arc::new(indrajala_memory::IncidentMemoryStore::new()),
        })
    }

    fn request(
        method: Method,
        uri: &str,
        token: Option<&str>,
        body: Option<Value>,
    ) -> Request<Body> {
        let mut builder = Request::builder().method(method).uri(uri);
        if let Some(token) = token {
            builder = builder.header(header::AUTHORIZATION, format!("Bearer {token}"));
        }
        match body {
            Some(body) => builder
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(body.to_string()))
                .expect("json request"),
            None => builder.body(Body::empty()).expect("empty request"),
        }
    }

    async fn call(
        router: Router,
        method: Method,
        uri: &str,
        token: Option<&str>,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let response = router
            .oneshot(request(method, uri, token, body))
            .await
            .expect("route response");
        let status = response.status();
        let bytes = to_bytes(response.into_body(), 1_000_000)
            .await
            .expect("body bytes");
        let body = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes)
                .unwrap_or_else(|_| json!({"raw": String::from_utf8_lossy(&bytes).to_string()}))
        };
        (status, body)
    }

    #[tokio::test]
    async fn v2_signal_ingest_creates_card_and_timeline() {
        let router = build_routes(test_state());

        let (status, accepted) = call(
            router.clone(),
            Method::POST,
            "/api/v2/signals/ingest",
            Some("admin-token"),
            Some(json!({
                "source": "alertmanager",
                "source_event_id": "alert-payment-api-crashloop",
                "signal_type": "alert",
                "severity": "critical",
                "cluster_name": "prod",
                "namespace": "payments",
                "service_name": "payment-api",
                "title": "payment-api CrashLoopBackOff after ConfigMap rollout",
                "labels": {"alertname": "CrashLoopBackOff"},
                "payload": {"startsAt": "2026-05-26T00:00:00Z"}
            })),
        )
        .await;
        assert_eq!(status, StatusCode::ACCEPTED);
        let card_id = accepted["card_id"].as_str().expect("card id").to_string();

        let (status, cards) = call(
            router.clone(),
            Method::GET,
            "/api/v2/cards?status=created&severity=critical",
            Some("viewer-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(cards.as_array().map(Vec::len), Some(1));
        assert_eq!(cards[0]["id"], card_id);

        let (status, timeline) = call(
            router.clone(),
            Method::GET,
            &format!("/api/v2/cards/{card_id}/timeline"),
            Some("viewer-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(timeline["events"].as_array().map(Vec::len), Some(1));

        let (status, card) = call(
            router,
            Method::GET,
            &format!("/cards/{card_id}"),
            Some("viewer-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(card["severity"], "critical");
        assert_eq!(card["risk_score"], 90);
    }

    #[tokio::test]
    async fn v2_multiple_alerts_correlate_into_one_card() {
        let router = build_routes(test_state());

        for restart_count in [3, 4] {
            let (status, accepted) = call(
                router.clone(),
                Method::POST,
                "/api/v2/signals/ingest",
                Some("admin-token"),
                Some(json!({
                    "source": "alertmanager",
                    "signal_type": "alert",
                    "severity": "high",
                    "cluster_name": "prod",
                    "namespace": "payments",
                    "service_name": "payment-api",
                    "title": "payment-api repeated restarts",
                    "labels": {"alertname": "RestartLoop", "service": "payment-api"},
                    "payload": {"restart_count": restart_count}
                })),
            )
            .await;
            assert_eq!(status, StatusCode::ACCEPTED);
            assert!(accepted["correlation_id"].as_str().is_some());
        }

        let (status, cards) = call(
            router.clone(),
            Method::GET,
            "/api/v2/cards?status=created&severity=high",
            Some("viewer-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(cards.as_array().map(Vec::len), Some(1));
        let card_id = cards[0]["id"].as_str().expect("card id");

        let (status, timeline) = call(
            router,
            Method::GET,
            &format!("/api/v2/cards/{card_id}/timeline"),
            Some("viewer-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(timeline["events"].as_array().map(Vec::len), Some(2));
    }

    #[tokio::test]
    async fn v2_alertmanager_webhook_payload_correlates_alert_group() {
        let router = build_routes(test_state());

        let (status, accepted) = call(
            router.clone(),
            Method::POST,
            "/api/v2/signals/ingest",
            Some("admin-token"),
            Some(json!({
                "receiver": "indrajala",
                "status": "firing",
                "externalURL": "https://alertmanager.example.local",
                "groupLabels": {
                    "alertname": "HighErrorRate",
                    "namespace": "payments"
                },
                "commonLabels": {
                    "alertname": "HighErrorRate",
                    "cluster": "prod",
                    "namespace": "payments",
                    "service": "payment-api",
                    "severity": "critical"
                },
                "commonAnnotations": {
                    "summary": "payment-api high error rate",
                    "description": "5xx rate exceeded the SLO burn threshold"
                },
                "alerts": [
                    {
                        "status": "firing",
                        "fingerprint": "am-fingerprint-a",
                        "labels": {"pod": "payment-api-7c9f-a"},
                        "annotations": {"runbook_url": "https://runbooks.example.local/payment-api"},
                        "startsAt": "2026-05-27T01:00:00Z",
                        "generatorURL": "https://prometheus.example.local/graph?g0.expr=errors"
                    },
                    {
                        "status": "firing",
                        "fingerprint": "am-fingerprint-b",
                        "labels": {"pod": "payment-api-7c9f-b"},
                        "startsAt": "2026-05-27T01:01:00Z",
                        "generatorURL": "https://prometheus.example.local/graph?g0.expr=errors"
                    }
                ]
            })),
        )
        .await;
        assert_eq!(status, StatusCode::ACCEPTED);
        assert_eq!(accepted["status"], "accepted");
        assert_eq!(accepted["count"], 2);

        let (status, cards) = call(
            router.clone(),
            Method::GET,
            "/api/v2/cards?status=created&severity=critical",
            Some("viewer-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(cards.as_array().map(Vec::len), Some(1));
        assert_eq!(cards[0]["affected_service"], "payment-api");

        let card_id = cards[0]["id"].as_str().expect("card id");
        let (status, timeline) = call(
            router,
            Method::GET,
            &format!("/api/v2/cards/{card_id}/timeline"),
            Some("viewer-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(timeline["events"].as_array().map(Vec::len), Some(2));
    }

    #[tokio::test]
    async fn safety_routes_enforce_rbac_policy_and_redaction() {
        let router = build_routes(test_state());

        let (status, denied) = call(
            router.clone(),
            Method::POST,
            "/api/v1/safety/evaluate",
            None,
            Some(json!({
                "action": "get-pods",
                "environment": "prod",
                "is_read_only": true,
                "confidence": 1.0
            })),
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(denied["error"], "Authentication required");

        let (status, forbidden) = call(
            router.clone(),
            Method::POST,
            "/api/v1/safety/evaluate",
            Some("viewer-token"),
            Some(json!({
                "action": "delete-namespace",
                "environment": "prod",
                "is_read_only": false,
                "confidence": 1.0
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(forbidden["allowed"], false);
        assert_eq!(forbidden["requires_approval"], true);
        assert_eq!(forbidden["risk_level"], "L5-CriticalForbidden");

        let (status, prod_change) = call(
            router.clone(),
            Method::POST,
            "/api/v1/safety/classify",
            Some("viewer-token"),
            Some(json!({
                "action": "rollout-restart deployment/payment-api",
                "target_environment": "prod",
                "is_read_only": false
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(prod_change["requires_approval"], true);

        let (status, redacted) = call(
            router.clone(),
            Method::POST,
            "/api/v1/safety/redact",
            Some("viewer-token"),
            Some(json!({
                "text": "token=abc123 password=hunter2 visible=value"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(!redacted["redacted_text"]
            .as_str()
            .unwrap_or_default()
            .contains("hunter2"));
        assert!(!redacted["redacted_text"]
            .as_str()
            .unwrap_or_default()
            .contains("abc123"));

        let (status, audit_denied) = call(
            router,
            Method::POST,
            "/api/v1/safety/audit",
            Some("viewer-token"),
            Some(json!({"limit": 10})),
        )
        .await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(audit_denied["required_role"], "admin");
    }

    #[tokio::test]
    async fn v2_manual_card_create_and_patch_are_wired() {
        let router = build_routes(test_state());

        let (status, created) = call(
            router.clone(),
            Method::POST,
            "/api/v2/cards",
            Some("admin-token"),
            Some(json!({
                "card_type": "approval",
                "title": "Approve non-prod rollout restart",
                "severity": "medium",
                "evidence": {"change": "rollout restart deployment/api"}
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let card_id = created["id"].as_str().expect("card id").to_string();

        let (status, patched) = call(
            router.clone(),
            Method::PATCH,
            &format!("/api/v2/cards/{card_id}"),
            Some("admin-token"),
            Some(json!({
                "status": "triaged",
                "suggested_fix": "Run restart in staging first",
                "rollback_plan": "Undo rollout if readiness fails"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(patched["status"], "triaged");
        assert_eq!(patched["suggested_fix"], "Run restart in staging first");

        let (status, timeline) = call(
            router,
            Method::GET,
            &format!("/api/v2/cards/{card_id}/timeline"),
            Some("viewer-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(timeline["events"].as_array().map(Vec::len), Some(2));
    }

    #[tokio::test]
    async fn router_auth_surface_and_admin_lifecycle_are_wired() {
        let router = build_routes(test_state());

        let (status, _) = call(router.clone(), Method::GET, "/health", None, None).await;
        assert_eq!(status, StatusCode::OK);

        let (status, auth_body) = call(
            router.clone(),
            Method::GET,
            "/api/v1/auth/challenge",
            None,
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(auth_body.get("challenge_id").is_some());

        let (status, denied) = call(
            router.clone(),
            Method::GET,
            "/api/v1/admin/users",
            None,
            None,
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(denied["error"], "Authentication required");

        let (status, forbidden) = call(
            router.clone(),
            Method::GET,
            "/api/v1/admin/users",
            Some("viewer-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(forbidden["required_role"], "super_admin");

        let (status, users) = call(
            router.clone(),
            Method::GET,
            "/api/v1/admin/users",
            Some("super-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(users["count"].as_u64().unwrap_or(0) >= 1);

        let (status, created) = call(
            router.clone(),
            Method::POST,
            "/api/v1/admin/users",
            Some("super-token"),
            Some(json!({
                "username": "ops",
                "password": "OpsStrong!2026",
                "role": "admin",
                "email": "ops@example.test",
                "display_name": "Ops Admin"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let user_id = created["id"].as_str().expect("created user id").to_string();

        let (status, _) = call(
            router.clone(),
            Method::PUT,
            &format!("/api/v1/admin/users/{user_id}"),
            Some("super-token"),
            Some(json!({
                "role": "viewer",
                "display_name": "Ops Viewer",
                "active": true,
                "password": "ViewerStrong!2026"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);

        let (status, security) = call(
            router.clone(),
            Method::GET,
            "/api/v1/admin/security",
            Some("super-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(security["password_min_length"], 8);

        let (status, _) = call(
            router.clone(),
            Method::PUT,
            "/api/v1/admin/security",
            Some("super-token"),
            Some(json!({
                "mfa_enabled": true,
                "mfa_required": false,
                "session_timeout_minutes": 120,
                "max_login_attempts": 4,
                "api_rate_limit_per_min": 90,
                "require_https": false,
                "password_min_length": 10,
                "audit_log_enabled": true,
                "rbac_strict_mode": true
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);

        let (status, providers) = call(
            router.clone(),
            Method::GET,
            "/api/v1/admin/ai/providers",
            Some("super-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(providers["slot_capacity"].as_u64().unwrap_or(0) > 0);

        let (status, _) = call(
            router.clone(),
            Method::POST,
            "/api/v1/admin/terminal/exec",
            Some("admin-token"),
            Some(json!({"command": ""})),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);

        let (status, _) = call(
            router,
            Method::DELETE,
            &format!("/api/v1/admin/users/{user_id}"),
            Some("super-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
    }

    #[tokio::test]
    async fn backend_and_tool_routes_validate_without_external_infra() {
        let router = build_routes(test_state());

        for uri in [
            "/api/config",
            "/api/v1/ai-engine/config",
            "/api/providers",
            "/api/v1/ai-engine/providers",
            "/api/engines/status",
            "/api/v1/ai-engine/engines/status",
        ] {
            let (status, _) = call(router.clone(), Method::GET, uri, None, None).await;
            assert!(
                status.is_success(),
                "GET {uri} should be reachable, got {status}"
            );
        }

        let (status, missing_job) = call(
            router.clone(),
            Method::GET,
            "/api/v1/ai-engine/run/missing/status",
            None,
            None,
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert_eq!(missing_job["error"], "job not found");

        let (status, manifest) = call(
            router.clone(),
            Method::GET,
            "/api/v1/neural/mcp/manifest",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(manifest["tools"]
            .as_array()
            .is_some_and(|tools| !tools.is_empty()));

        let (status, rpc) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/mcp/rpc",
            Some("admin-token"),
            Some(json!({"jsonrpc": "2.0", "id": 1, "method": "tools/list"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(rpc["result"]["tools"]
            .as_array()
            .is_some_and(|tools| !tools.is_empty()));

        let (status, card) = call(
            router.clone(),
            Method::GET,
            "/api/v1/neural/a2a/agent-card",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(card["name"], "INDRAJALA Neural Engine");

        let (status, envelope) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/a2a/envelope",
            Some("admin-token"),
            Some(json!({
                "sender": "operator",
                "recipient": "narada",
                "role": "user",
                "task": "diagnose",
                "content": "inspect pods"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(envelope["protocol"], "a2a.indrajala/v1");

        let (status, megatron) = call(
            router.clone(),
            Method::GET,
            "/api/v1/neural/megatron/status",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(megatron
            .as_object()
            .is_some_and(|object| !object.is_empty()));

        let (status, plans) = call(
            router.clone(),
            Method::GET,
            "/api/v1/healing/plans",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(plans["count"], 0);

        let (status, healing) = call(
            router.clone(),
            Method::POST,
            "/api/v1/healing/plans",
            Some("admin-token"),
            Some(json!({
                "target": "missing-platform::deployment/default/web",
                "action": "restart",
                "dry_run": true,
                "reason": "unit route smoke"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let plan_id = healing["plan_id"].as_str().expect("plan id").to_string();

        let (status, _) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/healing/plans/{plan_id}/approve"),
            Some("admin-token"),
            Some(json!({"decision": "approve", "note": "route test"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);

        let (status, _) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/healing/plans/{plan_id}/execute"),
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);

        let (status, executions) = call(
            router.clone(),
            Method::GET,
            "/api/v1/healing/executions",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(executions["count"], 1);

        for uri in [
            "/api/v1/backend/capabilities",
            "/api/v1/workspaces",
            "/api/v1/workspaces/ws-prod/policy",
            "/api/v1/approvals",
            "/api/v1/jobs",
            "/api/v1/backups",
            "/api/v1/scans",
            "/api/v1/vulnerabilities",
            "/api/v1/knowledge/nodes",
            "/api/v1/webhooks",
            "/api/v1/plugins",
            "/api/v1/secrets/rotations",
            "/api/v1/prerequisites",
            "/api/v1/prerequisites/runtime",
            "/api/v1/stack/updates",
            "/api/v1/plans",
            "/api/v1/exports",
            "/api/v1/terraform/runs",
            "/api/v1/ansible/executions",
            "/api/v1/gitops/syncs",
            "/api/v1/plugins/executions",
            "/api/v1/scim/reconciliations",
            "/api/v1/platform-discoveries",
            "/api/v1/notifications/channels",
            "/api/v1/notifications/approvals",
            "/api/v1/rollback/revisions",
            "/api/v1/workloads/restarts",
            "/api/v1/sla",
            "/api/v1/costs",
        ] {
            let (status, _) =
                call(router.clone(), Method::GET, uri, Some("super-token"), None).await;
            assert!(
                status.is_success(),
                "GET {uri} should be reachable, got {status}"
            );
        }

        let (status, _) = call(
            router.clone(),
            Method::PUT,
            "/api/v1/workspaces/ws-prod/policy",
            Some("super-token"),
            Some(json!({"read_only_default": false, "max_sessions_per_user": 10})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);

        let (status, approval) = call(
            router.clone(),
            Method::POST,
            "/api/v1/approvals",
            Some("admin-token"),
            Some(json!({"action": "rotate_secret", "target": "secret/prod"})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let approval_id = approval["id"].as_str().expect("approval id").to_string();

        let (status, _) = call(
            router.clone(),
            Method::GET,
            &format!("/api/v1/approvals/{approval_id}/impact"),
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);

        let (status, job) = call(
            router.clone(),
            Method::POST,
            "/api/v1/jobs",
            Some("admin-token"),
            Some(json!({"job_type": "diagnostic", "payload": {"scope": "unit"}, "priority": 7})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let job_id = job["id"].as_str().expect("job id").to_string();
        for (uri, body) in [
            (format!("/api/v1/jobs/{job_id}/start"), json!({})),
            (format!("/api/v1/jobs/{job_id}/complete"), json!({})),
        ] {
            let (status, _) = call(
                router.clone(),
                Method::POST,
                &uri,
                Some("admin-token"),
                Some(body),
            )
            .await;
            assert!(status.is_success(), "POST {uri} got {status}");
        }

        for (uri, body) in [
            (
                "/api/v1/tools/kubectl/list",
                json!({"platform_id": "missing", "kind": "pods"}),
            ),
            (
                "/api/v1/tools/kubectl/get",
                json!({"platform_id": "missing", "kind": "pod", "name": "web", "namespace": "default"}),
            ),
            (
                "/api/v1/tools/kubectl/logs",
                json!({"platform_id": "missing", "pod": "web", "namespace": "default"}),
            ),
            (
                "/api/v1/tools/kubectl/apply",
                json!({"platform_id": "missing", "manifest_yaml": "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: demo\n", "dry_run": true}),
            ),
            (
                "/api/v1/tools/kubectl/delete",
                json!({"platform_id": "missing", "kind": "pod", "name": "web", "namespace": "default", "dry_run": true}),
            ),
            (
                "/api/v1/tools/kubectl/scale",
                json!({"platform_id": "missing", "kind": "deployment", "name": "web", "namespace": "default", "replicas": 2}),
            ),
            (
                "/api/v1/tools/diagnostics/collect",
                json!({"platform_id": "missing", "namespaces": ["default"]}),
            ),
            (
                "/api/v1/tools/security/scan",
                json!({"platform_id": "missing", "namespace": "default", "set_baseline": false}),
            ),
            (
                "/api/v1/tools/security/drift",
                json!({"platform_id": "missing", "namespace": "default"}),
            ),
            (
                "/api/v1/tools/anomaly/predict",
                json!({"platform_id": "missing"}),
            ),
            (
                "/api/v1/tools/metrics/usage",
                json!({"platform_id": "missing", "kind": "pod"}),
            ),
            (
                "/api/v1/tools/docs/generate",
                json!({"platform_id": "missing", "kind": "deployment", "name": "web", "namespace": "default"}),
            ),
            (
                "/api/v1/tools/audit/production",
                json!({"platform_id": "missing"}),
            ),
            (
                "/api/v1/tools/cost/advisor",
                json!({"platform_id": "missing"}),
            ),
            (
                "/api/v1/tools/certs/scan",
                json!({"platform_id": "missing"}),
            ),
        ] {
            let (status, body) = call(
                router.clone(),
                Method::POST,
                uri,
                Some("admin-token"),
                Some(body),
            )
            .await;
            assert_eq!(status, StatusCode::NOT_FOUND, "{uri} -> {body:?}");
            assert_eq!(body["error"], "platform_not_found");
        }
    }

    #[tokio::test]
    async fn inbuilt_platform_completes_live_tool_gates_locally() {
        let router = build_routes(test_state());
        let (status, platform) = call(
            router.clone(),
            Method::POST,
            "/api/v1/platforms",
            Some("admin-token"),
            Some(json!({
                "name": "Inbuilt Dev",
                "platform_type": "inbuilt"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED, "{platform:?}");
        assert_eq!(platform["status"], "connected");
        assert_eq!(platform["platform_type"], "inbuilt");
        let platform_id = platform["id"].as_str().expect("platform id").to_string();

        for (method, uri, body, check_key) in [
            (
                Method::GET,
                format!("/api/v1/platforms/{platform_id}/dashboard"),
                None,
                "summary",
            ),
            (
                Method::POST,
                format!("/api/v1/platforms/{platform_id}/sync"),
                Some(json!({})),
                "summary",
            ),
        ] {
            let (status, body) =
                call(router.clone(), method, &uri, Some("admin-token"), body).await;
            assert!(status.is_success(), "{uri} -> {status} {body:?}");
            assert!(body.get(check_key).is_some(), "{uri} missing {check_key}");
        }

        let tool_cases = vec![
            (
                "/api/v1/tools/kubectl/list",
                json!({"platform_id": &platform_id, "kind": "pods", "namespace": "payments", "limit": 5}),
                "items",
            ),
            (
                "/api/v1/tools/kubectl/get",
                json!({"platform_id": &platform_id, "kind": "deployment", "name": "checkout-api", "namespace": "payments"}),
                "object",
            ),
            (
                "/api/v1/tools/kubectl/logs",
                json!({"platform_id": &platform_id, "pod": "checkout-api-6d9f84c9b4-q7k2p", "namespace": "payments", "container": "api", "tail_lines": 50}),
                "lines",
            ),
            (
                "/api/v1/tools/kubectl/apply",
                json!({"platform_id": &platform_id, "manifest_yaml": "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: simulator-config\n  namespace: payments\ndata:\n  enabled: 'true'\n", "dry_run": true}),
                "results",
            ),
            (
                "/api/v1/tools/kubectl/delete",
                json!({"platform_id": &platform_id, "kind": "pod", "name": "legacy-worker-risky", "namespace": "payments", "dry_run": true}),
                "result",
            ),
            (
                "/api/v1/tools/kubectl/scale",
                json!({"platform_id": &platform_id, "kind": "deployment", "name": "checkout-api", "namespace": "payments", "replicas": 4, "dry_run": true}),
                "result",
            ),
            (
                "/api/v1/tools/kubectl/exec",
                json!({"platform_id": &platform_id, "pod": "checkout-api-6d9f84c9b4-q7k2p", "namespace": "payments", "container": "api", "command": ["sh", "-c", "whoami"], "timeout_seconds": 2}),
                "stdout",
            ),
            (
                "/api/v1/tools/metrics/usage",
                json!({"platform_id": &platform_id, "namespace": "payments", "kind": "pod"}),
                "items",
            ),
            (
                "/api/v1/tools/docs/generate",
                json!({"platform_id": &platform_id, "kind": "deployment", "name": "checkout-api", "namespace": "payments"}),
                "files",
            ),
            (
                "/api/v1/tools/security/scan",
                json!({"platform_id": &platform_id, "namespace": "payments"}),
                "summary",
            ),
            (
                "/api/v1/tools/anomaly/predict",
                json!({"platform_id": &platform_id, "metrics": ["cpu_usage_pct", "memory_usage_pct"], "threshold": 90.0, "horizon_hours": 72}),
                "findings",
            ),
            (
                "/api/v1/tools/audit/production",
                json!({"platform_id": &platform_id, "namespace": "payments"}),
                "verdict",
            ),
            (
                "/api/v1/tools/cost/advisor",
                json!({"platform_id": &platform_id, "namespace": "payments"}),
                "workloads",
            ),
            (
                "/api/v1/tools/certs/scan",
                json!({"platform_id": &platform_id, "namespace": "payments"}),
                "items",
            ),
            (
                "/api/v1/tools/diagnostics/collect",
                json!({"platform_id": &platform_id, "namespaces": ["payments"], "per_kind_limit": 20}),
                "summary",
            ),
        ];

        for (uri, body, key) in tool_cases {
            let (status, response) = call(
                router.clone(),
                Method::POST,
                uri,
                Some("admin-token"),
                Some(body),
            )
            .await;
            assert!(status.is_success(), "{uri} -> {status} {response:?}");
            assert!(response.get(key).is_some(), "{uri} missing {key}");
            if uri != "/api/v1/tools/kubectl/apply" {
                assert_eq!(response["source"], "inbuilt_platform", "{uri}");
            }
        }

        let (status, baseline) = call(
            router.clone(),
            Method::POST,
            "/api/v1/tools/security/drift",
            Some("admin-token"),
            Some(
                json!({"platform_id": &platform_id, "namespace": "payments", "set_baseline": true}),
            ),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(baseline["baseline_set"], true);

        let (status, drift) = call(
            router.clone(),
            Method::POST,
            "/api/v1/tools/security/drift",
            Some("admin-token"),
            Some(json!({"platform_id": &platform_id, "namespace": "payments"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(drift["new_findings_since_baseline"], 0);

        let (status, audit) = call(
            router,
            Method::GET,
            "/api/v1/tools/audit",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(audit["count"].as_u64().unwrap_or_default() >= 4);
    }

    #[tokio::test]
    async fn oracle_and_system_routes_degrade_to_inbuilt_local_paths() {
        std::env::set_var("BRAINCORE_URL", "http://127.0.0.1:9");
        std::env::set_var("BRAINCORE_CHAT_PROVIDER_CHAIN", "local");
        let router = build_routes(test_state());

        for uri in [
            "/api/v1/oracle/status",
            "/api/v1/events",
            "/api/v1/metrics/runtime",
            "/api/v1/hardware/inventory",
            "/api/v1/grpc/descriptor",
            "/classic",
            "/assets/vendor/mermaid.min.js",
            "/assets/vendor/three.min.js",
        ] {
            let (status, body) = call(router.clone(), Method::GET, uri, None, None).await;
            assert!(status.is_success(), "{uri} -> {status} {body:?}");
        }

        let (status, denied) = call(
            router.clone(),
            Method::POST,
            "/api/v1/oracle/set-key",
            Some("admin-token"),
            Some(json!({})),
        )
        .await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(denied["error"], "Insufficient permissions");

        let (status, key_body) = call(
            router.clone(),
            Method::POST,
            "/api/v1/oracle/set-key",
            Some("super-token"),
            Some(json!({})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(key_body["active_provider"], "braincore");

        let (status, answer) = call(
            router.clone(),
            Method::POST,
            "/api/v1/oracle/ask",
            None,
            Some(json!({
                "question": "who created Narada?",
                "provider": "auto",
                "context": {"source": "unit"}
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(answer["answer"].as_str().unwrap_or_default().len() > 8);

        let (status, prediction) =
            call(router, Method::GET, "/api/v1/predict/all", None, None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(prediction["engine"], "braincore-lstm");
        assert!(prediction["error"]
            .as_str()
            .unwrap_or_default()
            .contains("BrainCore"));
    }

    #[tokio::test]
    async fn terminal_report_and_evidence_routes_are_local_first() {
        let router = build_routes(test_state());

        let (status, ssh) = call(
            router.clone(),
            Method::POST,
            "/api/v1/ssh/connections",
            Some("admin-token"),
            Some(json!({
                "name": "unit-agent",
                "host": "127.0.0.1",
                "port": 22,
                "username": "unit",
                "auth_type": "agent"
            })),
        )
        .await;
        assert!(status.is_success(), "create ssh -> {status} {ssh:?}");
        let ssh_id = ssh["id"].as_str().expect("ssh id").to_string();

        let (status, list) = call(
            router.clone(),
            Method::GET,
            "/api/v1/ssh/connections",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(list.as_array().map(|items| items.len()).unwrap_or(0) >= 1);

        let (status, missing_session) = call(
            router.clone(),
            Method::POST,
            "/api/v1/terminal/sessions",
            Some("admin-token"),
            Some(json!({
                "ssh_connection_id": uuid::Uuid::new_v4().to_string(),
                "node_id": "node-a",
                "platform": "inbuilt",
                "operator": "unit"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert!(missing_session["raw"]
            .as_str()
            .unwrap_or_default()
            .contains("not found"));

        let session_id = uuid::Uuid::new_v4().to_string();
        let (status, _) = call(
            router.clone(),
            Method::POST,
            "/api/v1/terminal/evidence/screenshot",
            Some("admin-token"),
            Some(json!({
                "session_id": &session_id,
                "label": "unit-screenshot",
                "png_b64": "aGVsbG8="
            })),
        )
        .await;
        assert_eq!(status, StatusCode::ACCEPTED);

        let (status, evidence) = call(
            router.clone(),
            Method::GET,
            "/api/v1/terminal/evidence",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(evidence.is_array());

        let (status, intent) = call(
            router.clone(),
            Method::POST,
            "/api/v1/narada/intent",
            Some("admin-token"),
            Some(json!({
                "input": "inspect this yaml before applying",
                "node_id": "node-a",
                "platform": "inbuilt",
                "attachments": [{
                    "filename": "manifest.yaml",
                    "mime": "",
                    "size": 4,
                    "content_b64": "dGVzdA=="
                }]
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(intent["attachments_stored"].as_array().unwrap().len(), 1);

        let (status, profiles) = call(
            router.clone(),
            Method::GET,
            "/api/v1/hardening/profiles",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(profiles.is_array());

        let (status, missing_profile) = call(
            router.clone(),
            Method::POST,
            "/api/v1/hardening/run",
            Some("admin-token"),
            Some(json!({"profile_id": "missing", "node_ids": ["node-a"]})),
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert!(missing_profile["raw"]
            .as_str()
            .unwrap_or_default()
            .contains("profile not found"));

        let (status, report) = call(
            router.clone(),
            Method::POST,
            "/api/v1/terminal/reports/generate",
            Some("admin-token"),
            Some(json!({"session_id": &session_id, "formats": ["json", "csv"]})),
        )
        .await;
        assert_eq!(status, StatusCode::OK, "{report:?}");
        let generated = report["generated"].as_array().expect("generated reports");
        assert_eq!(generated.len(), 2);
        let report_id = generated[0]["id"].as_str().expect("report id").to_string();

        let (status, reports) = call(
            router.clone(),
            Method::GET,
            "/api/v1/terminal/reports",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(reports.is_array());

        let (status, download) = call(
            router.clone(),
            Method::GET,
            &format!("/api/v1/terminal/reports/{report_id}/download"),
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(download.get("raw").is_some() || download.is_object());

        let (status, share) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/terminal/reports/{report_id}/share"),
            Some("admin-token"),
            Some(json!({})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        let token = share["token"].as_str().expect("share token");

        let (status, shared) = call(
            router.clone(),
            Method::GET,
            &format!("/api/v1/terminal/reports/share/{token}"),
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(shared.get("raw").is_some() || shared.is_object());

        let (status, _) = call(
            router,
            Method::DELETE,
            &format!("/api/v1/ssh/connections/{ssh_id}"),
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::NO_CONTENT);
    }

    #[tokio::test]
    async fn backend_mutation_routes_create_records_and_enforce_approval_guards() {
        let router = build_routes(test_state());

        let (status, channel) = call(
            router.clone(),
            Method::POST,
            "/api/v1/notifications/channels",
            Some("super-token"),
            Some(json!({
                "channel_type": "in_app",
                "name": "Approval inbox",
                "target": "control-plane",
                "enabled": true
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(channel["channel_type"], "in_app");

        let (status, approval) = call(
            router.clone(),
            Method::POST,
            "/api/v1/approvals",
            Some("admin-token"),
            Some(json!({"action": "restore_backup", "target": "cluster/prod"})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let approval_id = approval["id"].as_str().expect("approval id").to_string();

        for layer in ["visual", "click_hold", "type_confirm", "mfa", "multi_sig"] {
            let (status, approval) = call(
                router.clone(),
                Method::POST,
                &format!("/api/v1/approvals/{approval_id}/respond"),
                Some("admin-token"),
                Some(json!({
                    "response": "approve",
                    "layer": layer,
                    "evidence": format!("unit evidence for {layer}")
                })),
            )
            .await;
            assert_eq!(status, StatusCode::OK);
            if layer == "multi_sig" {
                assert_eq!(approval["status"], "approved");
            }
        }

        let (status, notifications) = call(
            router.clone(),
            Method::GET,
            "/api/v1/notifications/approvals",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(notifications["count"].as_u64().unwrap_or(0) >= 1);

        let (status, modified) = call(
            router.clone(),
            Method::POST,
            "/api/v1/approvals",
            Some("admin-token"),
            Some(json!({"action": "patch_config", "target": "workspace/policy"})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let modify_id = modified["id"].as_str().expect("modify approval id");
        let (status, modified) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/approvals/{modify_id}/respond"),
            Some("admin-token"),
            Some(json!({
                "response": "modify",
                "modified_payload": {"read_only_default": true}
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(modified["status"], "pending");

        let (status, agentic) = call(
            router.clone(),
            Method::POST,
            "/api/v1/agentic/approval",
            Some("admin-token"),
            Some(json!({
                "objective": "rotate a production secret through a sandboxed workflow",
                "workflow_id": "wf-unit",
                "target_platform": "kubernetes",
                "environment": "production",
                "planner_output": {
                    "artifact_type": "ansible",
                    "generated_artifacts": ["playbooks/rotate.yml"],
                    "rollback": {"strategy": "restore previous secret version"}
                },
                "critic_report": {
                    "approval_required": true,
                    "sandbox_required": true,
                    "required_tools": ["ansible-playbook"],
                    "destructive_patterns": ["secret mutation"]
                }
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let agentic_id = agentic["approval"]["id"]
            .as_str()
            .expect("agentic approval id");
        assert!(
            agentic["approval"]["impact"]["risk_score"]
                .as_f64()
                .unwrap_or_default()
                > 0.8
        );
        let (status, deferred) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/approvals/{agentic_id}/respond"),
            Some("admin-token"),
            Some(json!({"response": "defer", "defer_minutes": 5})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(deferred["status"], "deferred");
        let (status, rejected) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/approvals/{agentic_id}/respond"),
            Some("admin-token"),
            Some(json!({"response": "deny"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(rejected["status"], "rejected");

        let (status, blocked_job) = call(
            router.clone(),
            Method::POST,
            "/api/v1/jobs",
            Some("admin-token"),
            Some(json!({"job_type": "mutation", "payload": {"mutating": true}})),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(blocked_job["read_only_default"], true);

        let (status, job) = call(
            router.clone(),
            Method::POST,
            "/api/v1/jobs",
            Some("admin-token"),
            Some(json!({
                "job_type": "mutation",
                "payload": {"mutating": true},
                "approval_id": approval_id
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let job_id = job["id"].as_str().expect("approved job id").to_string();
        let (status, retrying) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/jobs/{job_id}/fail"),
            Some("admin-token"),
            Some(json!({"error": "transient", "retry": true})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(retrying["status"], "retrying");
        let (status, dead_letter) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/jobs/{job_id}/fail"),
            Some("admin-token"),
            Some(json!({"error": "terminal", "retry": false})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(dead_letter["status"], "dead_letter");
        let (status, dead_letters) = call(
            router.clone(),
            Method::GET,
            "/api/v1/jobs/dead-letter",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(dead_letters["count"].as_u64().unwrap_or(0) >= 1);

        let (status, backup) = call(
            router.clone(),
            Method::POST,
            "/api/v1/backups",
            Some("admin-token"),
            Some(json!({
                "platform_id": "prod-kubernetes-cluster",
                "namespaces": ["default", "payments"]
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(backup["components"]["etcd"], true);
        let backup_id = backup["id"].as_str().expect("backup id").to_string();

        let (status, restore) = call(
            router.clone(),
            Method::POST,
            "/api/v1/restores",
            Some("super-token"),
            Some(json!({
                "backup_id": backup_id,
                "platform_id": "prod-kubernetes-cluster",
                "approval_id": approval_id
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(restore["job_type"], "restore");

        let (status, scan) = call(
            router.clone(),
            Method::POST,
            "/api/v1/scans",
            Some("admin-token"),
            Some(json!({
                "platform_id": "prod-kubernetes-cluster",
                "scan_type": "image",
                "scanner_name": "trivy"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(scan["scanner_name"], "trivy");

        let (status, node) = call(
            router.clone(),
            Method::POST,
            "/api/v1/knowledge/nodes",
            Some("admin-token"),
            Some(json!({
                "category": "kubernetes",
                "title": "Restart budget",
                "body": "Payments pods should be restarted only after budget verification.",
                "tags": ["kubernetes", "payments"],
                "related": []
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(node["title"], "Restart budget");
        let (status, search) = call(
            router.clone(),
            Method::GET,
            "/api/v1/knowledge/search?q=payments",
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(search["count"].as_u64().unwrap_or(0) >= 1);

        let (status, webhook) = call(
            router.clone(),
            Method::POST,
            "/api/v1/webhooks",
            Some("super-token"),
            Some(json!({
                "name": "Unit webhook",
                "url": "https://example.test/hook",
                "secret": "unit-secret",
                "events": ["approval.created"]
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let webhook_id = webhook["webhook"]["id"]
            .as_str()
            .expect("webhook id")
            .to_string();
        let (status, _) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/webhooks/{webhook_id}/test"),
            Some("admin-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        let (status, invalid_webhook) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/incoming-webhooks/{webhook_id}"),
            None,
            Some(json!({"event": "approval.created"})),
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(invalid_webhook["error"], "invalid webhook signature");

        let (status, blocked_rotation) = call(
            router.clone(),
            Method::POST,
            "/api/v1/secrets/rotations",
            Some("super-token"),
            Some(json!({
                "platform_id": "prod-kubernetes-cluster",
                "secret_kind": "kubernetes_secret",
                "approval_id": "missing"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(blocked_rotation["read_only_default"], true);
        let (status, rotation) = call(
            router.clone(),
            Method::POST,
            "/api/v1/secrets/rotations",
            Some("super-token"),
            Some(json!({
                "platform_id": "prod-kubernetes-cluster",
                "secret_kind": "kubernetes_secret",
                "approval_id": approval_id
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(rotation["zero_downtime"], true);

        let (status, blocked_plan) = call(
            router.clone(),
            Method::POST,
            "/api/v1/plans",
            Some("admin-token"),
            Some(json!({
                "title": "Mutating plan",
                "goal": "scale workload",
                "steps": [{
                    "step_number": 1,
                    "title": "scale",
                    "action_type": "kubectl",
                    "action_payload": {"verb": "scale"},
                    "approval_required": true,
                    "rollback_action": null
                }]
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(blocked_plan["read_only_default"], true);
        let (status, plan) = call(
            router.clone(),
            Method::POST,
            "/api/v1/plans",
            Some("admin-token"),
            Some(json!({
                "title": "Read-only plan",
                "goal": "inspect workload",
                "platform_id": "prod-kubernetes-cluster"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(plan["steps"][0]["action_type"], "verify");

        for format in [
            "json",
            "html",
            "csv",
            "markdown",
            "prometheus",
            "kubernetes",
        ] {
            let (status, export) = call(
                router.clone(),
                Method::POST,
                "/api/v1/exports",
                Some("admin-token"),
                Some(json!({
                    "format": format,
                    "destination": "local-artifact",
                    "payload": {"title": format!("Unit {format} export"), "panels": []}
                })),
            )
            .await;
            assert_eq!(status, StatusCode::CREATED, "{format}: {export:?}");
            assert_eq!(export["format"], format);
            assert!(export["payload"]["artifact_bytes"].as_u64().unwrap_or(0) > 0);
        }
        let (status, unsupported_export) = call(
            router.clone(),
            Method::POST,
            "/api/v1/exports",
            Some("admin-token"),
            Some(json!({
                "format": "exe",
                "destination": "local-artifact",
                "payload": {}
            })),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(unsupported_export["error"], "unsupported export format");

        let (status, unsafe_tf) = call(
            router.clone(),
            Method::POST,
            "/api/v1/terraform/runs",
            Some("admin-token"),
            Some(json!({
                "workspace_name": "unit",
                "run_type": "plan",
                "files": {"../main.tf": "resource \"null_resource\" \"x\" {}"},
                "variables": {}
            })),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert!(unsafe_tf["error"]
            .as_str()
            .is_some_and(|error| error.contains("unsafe relative path")));
        let (status, blocked_tf) = call(
            router.clone(),
            Method::POST,
            "/api/v1/terraform/runs",
            Some("admin-token"),
            Some(json!({
                "workspace_name": "unit",
                "run_type": "apply",
                "files": {"main.tf": "resource \"null_resource\" \"x\" {}"},
                "variables": {}
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(blocked_tf["read_only_default"], true);

        let (status, blocked_ansible) = call(
            router.clone(),
            Method::POST,
            "/api/v1/ansible/executions",
            Some("admin-token"),
            Some(json!({
                "playbook_name": "risky.yml",
                "playbook_content": "- hosts: all\n  tasks:\n    - name: risky\n      shell: uptime\n",
                "check_mode": true
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(blocked_ansible["read_only_default"], true);
        let (status, ansible) = call(
            router.clone(),
            Method::POST,
            "/api/v1/ansible/executions",
            Some("admin-token"),
            Some(json!({
                "playbook_name": "safe.yml",
                "playbook_content": "- hosts: all\n  tasks:\n    - name: debug\n      debug:\n        msg: ok\n",
                "check_mode": true
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(ansible["risk_level"], "low");

        let (status, blocked_gitops) = call(
            router.clone(),
            Method::POST,
            "/api/v1/gitops/syncs",
            Some("admin-token"),
            Some(json!({
                "repository_url": "https://example.test/repo.git",
                "branch": "main",
                "dry_run": false
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(blocked_gitops["read_only_default"], true);

        let (status, unsupported_platform) = call(
            router.clone(),
            Method::POST,
            "/api/v1/platform-discoveries",
            Some("admin-token"),
            Some(json!({"platform_type": "mainframe", "config": {}})),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(unsupported_platform["error"], "unsupported platform type");
        let (status, discovery) = call(
            router.clone(),
            Method::POST,
            "/api/v1/platform-discoveries",
            Some("admin-token"),
            Some(json!({
                "platform_type": "kubernetes",
                "config": {"kubeconfig": "redacted"}
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(discovery["status"], "completed");

        let (status, config) = call(
            router.clone(),
            Method::POST,
            "/api/v1/configs/generate",
            Some("admin-token"),
            Some(json!({
                "platform_type": "kubernetes",
                "format": "json",
                "requirements": ["read-only"]
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(config["format"], "json");
        let (status, dashboard) = call(
            router.clone(),
            Method::POST,
            "/api/v1/dashboards/generate",
            Some("admin-token"),
            Some(json!({
                "name": "Unit dashboard",
                "platform_id": "prod-kubernetes-cluster",
                "format": "grafana"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert!(dashboard["discovered_panels"]
            .as_array()
            .is_some_and(|panels| panels.len() >= 5));

        let (status, rollback) = call(
            router.clone(),
            Method::POST,
            "/api/v1/rollback/revisions",
            Some("admin-token"),
            Some(json!({
                "workload_id": "deployment/default/web",
                "revision": 3,
                "manifest": {"kind": "Deployment"}
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert!(rollback["rollback_plan"]
            .as_array()
            .is_some_and(|plan| !plan.is_empty()));
        let (status, restart) = call(
            router.clone(),
            Method::POST,
            "/api/v1/workloads/restarts",
            Some("admin-token"),
            Some(json!({
                "workload_id": "deployment/default/web",
                "namespace": "default",
                "restart_count": 2,
                "reason": "unit observation"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(restart["restart_count"], 2);

        let script_path =
            std::env::temp_dir().join(format!("indrajala-plugin-{}.sh", uuid::Uuid::new_v4()));
        std::fs::write(
            &script_path,
            "#!/usr/bin/env bash\ncat >/dev/null\nprintf '{\"ok\":true,\"source\":\"unit\"}\\n'\n",
        )
        .expect("plugin script");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mut perms = std::fs::metadata(&script_path)
                .expect("script metadata")
                .permissions();
            perms.set_mode(0o700);
            std::fs::set_permissions(&script_path, perms).expect("script permissions");
        }
        let (status, disabled_plugin) = call(
            router.clone(),
            Method::POST,
            "/api/v1/plugins",
            Some("super-token"),
            Some(json!({
                "name": "disabled",
                "version": "0.1.0",
                "runtime": "subprocess",
                "checksum": "registration-only",
                "enabled": false
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let disabled_id = disabled_plugin["id"].as_str().expect("disabled plugin id");
        let (status, disabled_invoke) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/plugins/{disabled_id}/invoke"),
            Some("super-token"),
            Some(json!({"input": {"ping": true}})),
        )
        .await;
        assert_eq!(status, StatusCode::CONFLICT);
        assert_eq!(disabled_invoke["error"], "plugin disabled");

        let (status, plugin) = call(
            router.clone(),
            Method::POST,
            "/api/v1/plugins",
            Some("super-token"),
            Some(json!({
                "name": "unit plugin",
                "version": "0.1.0",
                "runtime": "subprocess",
                "checksum": "registration-only",
                "entrypoint": script_path.display().to_string(),
                "enabled": true
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let plugin_id = plugin["id"].as_str().expect("plugin id");
        let (status, execution) = call(
            router.clone(),
            Method::POST,
            &format!("/api/v1/plugins/{plugin_id}/invoke"),
            Some("super-token"),
            Some(json!({"execution_type": "handle", "input": {"ping": true}})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(execution["status"], "completed");
        assert_eq!(execution["output"]["ok"], true);

        let (status, scim_user) = call(
            router.clone(),
            Method::POST,
            "/api/v1/scim/v2/Users",
            Some("super-token"),
            Some(json!({
                "userName": "scim.unit",
                "active": true,
                "role": "viewer",
                "name": {"formatted": "SCIM Unit"},
                "emails": [{"value": "scim@example.test", "primary": true}]
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let scim_user_id = scim_user["id"].as_str().expect("scim user id").to_string();
        let (status, _) = call(
            router.clone(),
            Method::GET,
            &format!("/api/v1/scim/v2/Users/{scim_user_id}"),
            Some("super-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        let (status, patched_user) = call(
            router.clone(),
            Method::PATCH,
            &format!("/api/v1/scim/v2/Users/{scim_user_id}"),
            Some("super-token"),
            Some(json!({
                "Operations": [{
                    "op": "replace",
                    "path": "name.formatted",
                    "value": "SCIM Patched"
                }]
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(patched_user["name"]["formatted"], "SCIM Patched");
        let (status, replaced_user) = call(
            router.clone(),
            Method::PUT,
            &format!("/api/v1/scim/v2/Users/{scim_user_id}"),
            Some("super-token"),
            Some(json!({
                "userName": "scim.unit",
                "active": false,
                "role": "admin",
                "name": {"formatted": "SCIM Replaced"},
                "emails": [{"value": "replaced@example.test", "primary": true}]
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(replaced_user["active"], false);

        let (status, group) = call(
            router.clone(),
            Method::POST,
            "/api/v1/scim/v2/Groups",
            Some("super-token"),
            Some(json!({
                "displayName": "Ops Admins",
                "externalId": "ops-admins",
                "members": [{"value": scim_user_id}],
                "role": "admin",
                "active": true
            })),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        let group_id = group["id"].as_str().expect("group id").to_string();
        let (status, patched_group) = call(
            router.clone(),
            Method::PATCH,
            &format!("/api/v1/scim/v2/Groups/{group_id}"),
            Some("super-token"),
            Some(json!({
                "Operations": [
                    {"op": "replace", "path": "displayName", "value": "Ops Admins Patched"},
                    {"op": "remove", "path": "members", "value": scim_user_id}
                ]
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(patched_group["displayName"], "Ops Admins Patched");
        let (status, reconcile) = call(
            router.clone(),
            Method::POST,
            "/api/v1/scim/reconciliations",
            Some("super-token"),
            Some(json!({"reconciliation_type": "full", "apply_group_roles": true})),
        )
        .await;
        assert_eq!(status, StatusCode::CREATED);
        assert_eq!(reconcile["status"], "completed");
        let (status, _) = call(
            router.clone(),
            Method::DELETE,
            &format!("/api/v1/scim/v2/Groups/{group_id}"),
            Some("super-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        let (status, _) = call(
            router,
            Method::DELETE,
            &format!("/api/v1/scim/v2/Users/{scim_user_id}"),
            Some("super-token"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
    }

    #[tokio::test]
    async fn ai_engine_routes_cover_local_fallback_and_megatron_surfaces() {
        std::env::set_var("BRAINCORE_CHAT_PROVIDER_CHAIN", "local");
        std::env::set_var("BRAINCORE_CHAT_URL", "http://127.0.0.1:9/api/v1/chat");
        std::env::set_var("BRAINCORE_MEMORY_URL", "http://127.0.0.1:9/api/v1/memory");
        std::env::set_var("BRAINCORE_RESEARCH_URL", "http://127.0.0.1:9/research");
        std::env::set_var("BRAINCORE_TRAINING_URL", "http://127.0.0.1:9/training");

        let router = build_routes(test_state());

        let (status, config) = call(
            router.clone(),
            Method::GET,
            "/api/v1/ai-engine/config",
            None,
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(config.get("platforms").is_some());

        let (status, models) = call(
            router.clone(),
            Method::POST,
            "/api/v1/ai-engine/config/models",
            None,
            Some(json!({
                "see_model": "unit-see",
                "predict_model": "unit-predict",
                "heal_model": "unit-heal",
                "platform_models": {"groq:see": "unit-platform-see"}
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(models["model_overrides"]["see_model"], "unit-see");

        let (status, platform) = call(
            router.clone(),
            Method::POST,
            "/api/v1/ai-engine/config/platform",
            None,
            Some(json!({"active": "openshift"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(platform["active"], "openshift");
        let (status, invalid_platform) = call(
            router.clone(),
            Method::POST,
            "/api/v1/ai-engine/config/platform",
            None,
            Some(json!({"active": "mainframe"})),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert!(invalid_platform["error"]
            .as_str()
            .is_some_and(|error| error.contains("unsupported kube platform")));

        let (status, platform_model) = call(
            router.clone(),
            Method::POST,
            "/api/v1/ai-engine/config/platform-model",
            None,
            Some(json!({"provider": "groq", "phase": "see", "model": "route-see"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(
            platform_model["model_overrides"]["platform_models"]["groq:see"],
            "route-see"
        );

        let (status, forbidden_key) = call(
            router.clone(),
            Method::POST,
            "/api/v1/ai-engine/providers/groq/key",
            Some("viewer-token"),
            Some(json!({"api_key": "gsk_unit", "enabled": true})),
        )
        .await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(forbidden_key["required_role"], "super_admin");
        let (status, key_status) = call(
            router.clone(),
            Method::POST,
            "/api/v1/ai-engine/providers/groq/key",
            Some("super-token"),
            Some(json!({"api_key": "gsk_unit", "enabled": true})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(key_status["provider"], "groq");
        assert_eq!(key_status["api_key_set"], true);
        assert!(key_status.get("api_key").is_none());

        let (status, provider_test) = call(
            router.clone(),
            Method::POST,
            "/api/v1/ai-engine/providers/cerebras/test",
            Some("super-token"),
            Some(json!({"phase": "see", "prompt": "ping"})),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_GATEWAY);
        assert!(provider_test["error"]
            .as_str()
            .is_some_and(|error| error.contains("Missing API key")));

        let (status, accepted) = call(
            router.clone(),
            Method::POST,
            "/api/v1/ai-engine/run",
            None,
            Some(json!({
                "namespace": "default",
                "logs": "Error: CrashLoopBackOff\nWarning: restart back-off\n"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::ACCEPTED);
        let job_id = accepted["job_id"].as_str().expect("job id").to_string();
        let (status, job_status) = call(
            router.clone(),
            Method::GET,
            &format!("/api/v1/ai-engine/run/{job_id}/status"),
            None,
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(job_status["job_id"], job_id);

        let (status, react) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/react",
            Some("admin-token"),
            Some(json!({
                "query": "Inspect pod crashes in default without mutating anything",
                "namespace": "default",
                "approved": false,
                "max_iterations": 1,
                "use_persistent_memory": false
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(react.get("final_answer").is_some());

        let (status, reasoning) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/reason",
            Some("admin-token"),
            Some(json!({
                "query": "Prove the remediation plan never deletes production secrets",
                "namespace": "default",
                "max_depth": 2,
                "exploration_budget": 4,
                "use_persistent_memory": false
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(reasoning.get("selected_strategy").is_some());

        let (status, society) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/society",
            Some("admin-token"),
            Some(json!({
                "query": "Create a dry-run only plan for a CrashLoopBackOff",
                "namespace": "default",
                "use_persistent_memory": false
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(society["agents"]
            .as_array()
            .is_some_and(|agents| !agents.is_empty()));

        let (status, health) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/self-heal",
            Some("admin-token"),
            Some(json!({
                "braincore_url": "http://127.0.0.1:9",
                "vector_db_path": "/tmp",
                "recent_llm_calls": 10,
                "recent_llm_failures": 1
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(health["metrics"]
            .as_array()
            .is_some_and(|metrics| !metrics.is_empty()));

        let (status, dashboard_patch) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/dashboard-patch",
            Some("admin-token"),
            Some(json!({
                "current_config": {"title": "Old", "panels": []},
                "merge_patch": {"title": "New"},
                "approved": true,
                "approver": "unit"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(dashboard_patch["accepted"], true);

        let (status, engine_review) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/self-modification/review",
            Some("super-token"),
            Some(json!({
                "title": "unit patch",
                "summary": "exercise the review route",
                "files": [{"path": "crates/agents/src/lib.rs", "action": "modify", "content": "// test"}],
                "approved": false
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(engine_review["blocked"], true);

        let (status, research) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/research",
            Some("admin-token"),
            Some(json!({
                "query": "compare Kubernetes CrashLoopBackOff mitigations",
                "sources": ["arxiv:2501.00001", "https://example.test/security-note"],
                "max_sources": 2,
                "experimental_sandbox": true
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(research["sources"]
            .as_array()
            .is_some_and(|sources| !sources.is_empty()));

        let (status, curation) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/training/curate",
            Some("admin-token"),
            Some(json!({
                "min_confidence": 40,
                "max_examples": 2,
                "include_failed": true,
                "require_user_approval": false
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(curation["examples"].as_array().is_some());

        let (status, prompt) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/training/prompt/optimize",
            Some("admin-token"),
            Some(json!({
                "prompt_name": "incident-summary",
                "baseline_prompt": "Summarize the incident with safety context and exact dry-run evidence.",
                "metric": "safety_compliance",
                "max_examples": 2
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(prompt["prompt_name"], "incident-summary");

        let now = Utc::now();
        let (status, consciousness) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/consciousness/event",
            Some("admin-token"),
            Some(json!({
                "event": {
                    "event_id": "evt-unit-crash",
                    "kind": "kubernetes_pod_crash",
                    "source": "unit-test",
                    "namespace": "default",
                    "payload": {"pod": "web", "namespace": "default"},
                    "priority": "critical",
                    "received_at": now
                },
                "dry_run": true
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(consciousness["accepted"], true);
        let (status, morning) = call(
            router.clone(),
            Method::POST,
            "/api/v1/neural/consciousness/morning-brief",
            Some("admin-token"),
            Some(json!({"namespace": "default", "include_research_alerts": true})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(morning["dry_run"], true);

        let megatron_cases = [
            (
                "/api/v1/neural/megatron/verify",
                json!({
                    "theorem": "theorem stable_state : pod_ready = pod_ready",
                    "proof": "{\"rule\":\"reflexivity\",\"claim\":\"pod_ready = pod_ready\"}"
                }),
                "verified",
            ),
            (
                "/api/v1/neural/megatron/symbolic",
                json!({"assertions": ["pod_ready", "not pod_ready"]}),
                "satisfiable",
            ),
            (
                "/api/v1/neural/megatron/thought-graph",
                json!({"query": "inspect crashloop", "beam_width": 2, "depth": 2}),
                "best_path",
            ),
            (
                "/api/v1/neural/megatron/security",
                json!({
                    "action": "delete deployment",
                    "target": "prod/api",
                    "environment": "prod",
                    "capabilities": ["delete:prod", "read:prod"]
                }),
                "allowed",
            ),
            (
                "/api/v1/neural/megatron/stabilize",
                json!({
                    "heartbeats": [{
                        "agent_id": "agent-a",
                        "state_hash": "hash-a",
                        "token": 1,
                        "load": 0.2,
                        "timestamp": now
                    }],
                    "verified_actions": []
                }),
                "stable",
            ),
            (
                "/api/v1/neural/megatron/federated",
                json!({
                    "client_updates": [[10.0, 0.0], [0.0, 2.0]],
                    "clip_norm": 1.0,
                    "noise_multiplier": 0.0,
                    "epsilon": 3.0,
                    "delta": 0.00001
                }),
                "privacy_budget_ok",
            ),
            (
                "/api/v1/neural/megatron/defense",
                json!({
                    "event_id": "def-unit",
                    "severity": "critical",
                    "indicators": ["credential_exfiltration"],
                    "affected_components": ["api"]
                }),
                "hardening_actions",
            ),
            (
                "/api/v1/neural/megatron/browser-intelligence",
                json!({"task": "run local embedding search", "webgpu": true, "webnn": false}),
                "runtime",
            ),
            (
                "/api/v1/neural/megatron/governance",
                json!({
                    "task_id": "gov-unit",
                    "actions": ["dry_run"],
                    "benchmark_scores": [0.91, 0.93]
                }),
                "benchmark_status",
            ),
        ];
        for (uri, body, expected_key) in megatron_cases {
            let (status, response) = call(
                router.clone(),
                Method::POST,
                uri,
                Some("admin-token"),
                Some(body),
            )
            .await;
            assert_eq!(status, StatusCode::OK, "{uri}: {response:?}");
            assert!(response.get(expected_key).is_some(), "{uri}: {response:?}");
        }

        let (status, improvement) = call(
            router,
            Method::POST,
            "/api/v1/neural/megatron/self-improvement",
            Some("super-token"),
            Some(json!({
                "candidate_name": "unit-router",
                "baseline_success_rate": 0.80,
                "candidate_success_rate": 0.92,
                "sample_size": 120,
                "max_regression_pp": 0.05,
                "proof": {
                    "theorem": "theorem stable_state : pod_ready = pod_ready",
                    "proof": "{\"rule\":\"reflexivity\",\"claim\":\"pod_ready = pod_ready\"}"
                }
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(improvement.get("accepted_for_pr").is_some());
    }
}
