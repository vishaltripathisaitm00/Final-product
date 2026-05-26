// src/indrajala/pipeline.rs - Indrajala (c)

//! SEE -> PREDICT -> HEAL orchestration with hosted and offline fallbacks.

use std::sync::Arc;
use std::time::Instant;

use tracing::warn;

use crate::indrajala::{
    error::{IndrjalaError, IndrjalaResult},
    fallback::FallbackEngine,
    kube::source_for_platform,
    models::{KubePlatform, Phase, PhaseDuration, PipelineOutput, PlatformUsed},
    prompts::{HEAL_PROMPT, PREDICT_PROMPT, SEE_PROMPT},
};

/// Executes the fixed three-phase autonomous inference pipeline.
pub struct InferencePipeline {
    fallback: Arc<FallbackEngine>,
    offline_rules_fallback: bool,
}

impl InferencePipeline {
    /// Create a pipeline using a shared fallback engine.
    pub fn new(fallback: Arc<FallbackEngine>, offline_rules_fallback: bool) -> Self {
        Self {
            fallback,
            offline_rules_fallback,
        }
    }

    /// Fetch live logs from the selected platform and run SEE -> PREDICT -> HEAL.
    pub async fn run_full_pipeline(
        &self,
        platform: KubePlatform,
        namespace: &str,
    ) -> IndrjalaResult<PipelineOutput> {
        let source = source_for_platform(platform).await?;
        let logs = source.fetch_logs(namespace).await?;
        self.run_full_pipeline_with_logs(platform, namespace, &logs)
            .await
    }

    /// Run SEE -> PREDICT -> HEAL against supplied logs for uploaded reports or offline tests.
    pub async fn run_full_pipeline_with_logs(
        &self,
        platform: KubePlatform,
        namespace: &str,
        logs: &str,
    ) -> IndrjalaResult<PipelineOutput> {
        let (anomaly_summary, see_engine, see_ms) = self
            .phase_see(platform, namespace, logs)
            .await
            .map_err(add_phase_context("see"))?;

        let (remediation_plan, predict_engine, predict_ms) = self
            .phase_predict(platform, namespace, &anomaly_summary)
            .await
            .map_err(add_phase_context("predict"))?;

        let (executable_fix, heal_engine, heal_ms) = self
            .phase_heal(platform, namespace, &remediation_plan)
            .await
            .map_err(add_phase_context("heal"))?;

        Ok(PipelineOutput {
            anomaly_summary,
            remediation_plan,
            executable_fix,
            platform_used: PlatformUsed {
                see: see_engine,
                predict: predict_engine,
                heal: heal_engine,
            },
            duration_ms: PhaseDuration {
                see: see_ms,
                predict: predict_ms,
                heal: heal_ms,
            },
        })
    }

    /// Run SEE anomaly extraction.
    pub async fn phase_see(
        &self,
        platform: KubePlatform,
        namespace: &str,
        logs: &str,
    ) -> IndrjalaResult<(String, String, u64)> {
        let input = format!(
            "platform={}\nnamespace={}\nlogs:\n{}",
            platform.display_name(),
            namespace,
            logs
        );
        self.run_phase_or_local(Phase::See, SEE_PROMPT, &input, platform, namespace)
            .await
    }

    /// Run PREDICT root-cause reasoning.
    pub async fn phase_predict(
        &self,
        platform: KubePlatform,
        namespace: &str,
        anomalies: &str,
    ) -> IndrjalaResult<(String, String, u64)> {
        let input = format!(
            "platform={}\nnamespace={}\nanomalies:\n{}",
            platform.display_name(),
            namespace,
            anomalies
        );
        self.run_phase_or_local(Phase::Predict, PREDICT_PROMPT, &input, platform, namespace)
            .await
    }

    /// Run HEAL command generation.
    pub async fn phase_heal(
        &self,
        platform: KubePlatform,
        namespace: &str,
        plan: &str,
    ) -> IndrjalaResult<(String, String, u64)> {
        let input = format!(
            "platform={}\nnamespace={}\nremediation_plan:\n{}",
            platform.display_name(),
            namespace,
            plan
        );
        self.run_phase_or_local(Phase::Heal, HEAL_PROMPT, &input, platform, namespace)
            .await
    }

    async fn run_phase_or_local(
        &self,
        phase: Phase,
        prompt: &str,
        input: &str,
        platform: KubePlatform,
        namespace: &str,
    ) -> IndrjalaResult<(String, String, u64)> {
        match self.fallback.run_with_fallback(phase, prompt, input).await {
            Ok(result) => Ok(result),
            Err(error) if self.offline_rules_fallback => {
                warn!(phase = phase.as_str(), %error, "using local deterministic inference fallback");
                let started = Instant::now();
                let content = local_phase_result(phase, platform, namespace, input);
                Ok((
                    content,
                    "LocalRules".to_string(),
                    started.elapsed().as_millis() as u64,
                ))
            }
            Err(error) => Err(error),
        }
    }
}

fn add_phase_context(
    phase: &'static str,
) -> impl FnOnce(IndrjalaError) -> IndrjalaError + Send + Sync + 'static {
    move |error| IndrjalaError::ConfigError(format!("{phase} phase failed: {error}"))
}

fn local_phase_result(
    phase: Phase,
    platform: KubePlatform,
    namespace: &str,
    input: &str,
) -> String {
    match phase {
        Phase::See => local_see(platform, namespace, input),
        Phase::Predict => local_predict(input),
        Phase::Heal => local_heal(namespace, input),
    }
}

fn local_see(platform: KubePlatform, namespace: &str, input: &str) -> String {
    let mut anomalies = Vec::new();
    for line in input.lines().filter(|line| is_anomalous(line)).take(120) {
        let severity = if contains_any(
            line,
            &["fatal", "panic", "oomkilled", "crashloopbackoff", "evicted"],
        ) {
            "CRITICAL"
        } else if contains_any(line, &["error", "failed", "killed"]) {
            "HIGH"
        } else {
            "MEDIUM"
        };
        let component = extract_component(line).unwrap_or_else(|| "unknown".to_string());
        anomalies.push(format!(
            "[{}] [{}] [{}] [{}] {}",
            severity,
            platform.display_name(),
            namespace,
            component,
            line.trim()
        ));
    }

    if anomalies.is_empty() {
        "NO_ANOMALIES_DETECTED".to_string()
    } else {
        anomalies.join("\n")
    }
}

fn local_predict(input: &str) -> String {
    if input.contains("NO_ANOMALIES_DETECTED") {
        return "1. Resource: namespace workload set; Action: keep current state and continue low-impact monitoring; Expected outcome: no remediation is applied because no anomaly was detected.".to_string();
    }

    let mut steps = Vec::new();
    let mut index = 1_u32;
    for line in input.lines().filter(|line| line.contains('[')).take(12) {
        let lower = line.to_ascii_lowercase();
        let resource = extract_component(line).unwrap_or_else(|| "affected workload".to_string());
        let action = if contains_any(&lower, &["oomkilled", "out of memory"]) {
            "inspect memory requests/limits, recent deploy diff, and scale or patch limits after approval"
        } else if contains_any(&lower, &["crashloopbackoff", "panic", "fatal"]) {
            "inspect previous container logs, verify config and secrets, then restart or roll back the owning controller after approval"
        } else if contains_any(&lower, &["evicted", "nodepressure", "diskpressure"]) {
            "inspect node pressure, free ephemeral storage, and reschedule workload after approval"
        } else if contains_any(&lower, &["failed", "error"]) {
            "describe the resource, inspect events, and apply the smallest targeted patch after approval"
        } else {
            "collect diagnostics and keep the workload under observation"
        };
        steps.push(format!(
            "{}. Resource: {}; Action: {}; Expected outcome: platform health signal returns to normal and repeat anomaly stops.",
            index, resource, action
        ));
        index = index.saturating_add(1);
    }

    if steps.is_empty() {
        "1. Resource: affected workload; Action: collect namespace events and pod diagnostics; Expected outcome: root cause evidence is available before any mutation.".to_string()
    } else {
        steps.join("\n")
    }
}

fn local_heal(namespace: &str, input: &str) -> String {
    if input.contains("no remediation is applied") {
        return format!(
            "# Heal Step 1 - namespace monitoring\nkubectl get pods -n {namespace} -o wide\nkubectl get events -n {namespace} --sort-by=.lastTimestamp"
        );
    }

    let mut blocks = Vec::new();
    let mut seen = std::collections::BTreeSet::new();
    for (index, line) in input
        .lines()
        .filter(|line| line.contains("Resource:"))
        .take(8)
        .enumerate()
    {
        let resource = extract_after(line, "Resource:")
            .and_then(|value| value.split(';').next().map(str::trim))
            .filter(|value| !value.is_empty())
            .unwrap_or("affected-workload");
        if !seen.insert(resource.to_string()) {
            continue;
        }
        let step = index.saturating_add(1);
        blocks.push(format!(
            "# Heal Step {step} - {resource}\nkubectl get pods -n {namespace} -o wide\nkubectl describe pod -n {namespace} {resource} || true\nkubectl logs -n {namespace} {resource} --previous --tail=200 || true\nkubectl get events -n {namespace} --field-selector involvedObject.name={resource} --sort-by=.lastTimestamp || true"
        ));
    }

    if blocks.is_empty() {
        blocks.push(format!(
            "# Heal Step 1 - namespace diagnostics\nkubectl get pods -n {namespace} -o wide\nkubectl get events -n {namespace} --sort-by=.lastTimestamp"
        ));
    }
    blocks.join("\n")
}

fn is_anomalous(line: &str) -> bool {
    contains_any(
        line,
        &[
            "error",
            "warn",
            "fatal",
            "panic",
            "oomkilled",
            "crashloopbackoff",
            "evicted",
            "failed",
            "killed",
        ],
    )
}

fn contains_any(value: &str, needles: &[&str]) -> bool {
    let lower = value.to_ascii_lowercase();
    needles.iter().any(|needle| lower.contains(needle))
}

fn extract_component(line: &str) -> Option<String> {
    for key in ["pod=", "container=", "component=", "prometheusrule="] {
        if let Some(value) = extract_after(line, key) {
            let token = value
                .split(|ch: char| ch.is_whitespace() || ch == ']' || ch == ',')
                .next()
                .unwrap_or("")
                .trim();
            if !token.is_empty() {
                return Some(token.to_string());
            }
        }
    }
    None
}

fn extract_after<'a>(line: &'a str, needle: &str) -> Option<&'a str> {
    let index = line.find(needle)?;
    line.get(index.saturating_add(needle.len())..)
}
