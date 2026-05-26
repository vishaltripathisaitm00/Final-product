use crate::executor::HealingAction;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealingSignal {
    pub kind: String,
    pub target: String,
    pub severity: u8,
    pub recurrence: u32,
    pub blast_radius: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StrategyTemplate {
    pub id: String,
    pub action: HealingAction,
    pub match_terms: Vec<String>,
    pub min_severity: u8,
    pub approval_required: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct StrategyDecision {
    pub strategy_id: String,
    pub action: HealingAction,
    pub score: f64,
    pub approval_required: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IncidentFeedback {
    pub strategy_id: String,
    pub incident_id: String,
    pub success: bool,
    pub recovery_seconds: u64,
    pub operator_override: bool,
    pub tokens_used: usize,
    pub recorded_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct OptimizedIncidentContext {
    pub text: String,
    pub estimated_tokens: usize,
    pub dropped_keys: Vec<String>,
}

#[derive(Default)]
pub struct EffectivenessTracker {
    successes: BTreeMap<String, u64>,
    attempts: BTreeMap<String, u64>,
}

impl EffectivenessTracker {
    pub fn record(&mut self, strategy_id: impl Into<String>, success: bool) {
        let id = strategy_id.into();
        *self.attempts.entry(id.clone()).or_insert(0) += 1;
        if success {
            *self.successes.entry(id).or_insert(0) += 1;
        }
    }

    pub fn effectiveness(&self, strategy_id: &str) -> f64 {
        let attempts = *self.attempts.get(strategy_id).unwrap_or(&0);
        if attempts == 0 {
            return 0.6;
        }
        *self.successes.get(strategy_id).unwrap_or(&0) as f64 / attempts as f64
    }

    pub fn train(&mut self, feedback: &[IncidentFeedback]) {
        for item in feedback {
            self.record(&item.strategy_id, item.success && !item.operator_override);
            if item.success && item.recovery_seconds <= 300 {
                self.record(&item.strategy_id, true);
            }
            if item.tokens_used > 4096 {
                self.record(&item.strategy_id, false);
            }
        }
    }
}

pub fn default_strategies() -> Vec<StrategyTemplate> {
    use HealingAction::*;
    vec![
        strategy(
            "k8s-restart-crashloop",
            RestartService,
            ["crashloop", "restart", "pod"],
            4,
            false,
        ),
        strategy(
            "k8s-delete-evicted-pods",
            Custom("delete_evicted_pods".into()),
            ["evicted", "pod", "cleanup"],
            3,
            false,
        ),
        strategy(
            "k8s-redeploy-workload",
            RedeployWorkload,
            ["deployment", "rollout", "unavailable"],
            5,
            true,
        ),
        strategy(
            "k8s-rollout-restart",
            Custom("rollout_restart".into()),
            ["rollout", "stale", "config"],
            4,
            false,
        ),
        strategy(
            "k8s-scale-replicas",
            Custom("scale_replicas".into()),
            ["replica", "capacity", "scale"],
            5,
            true,
        ),
        strategy(
            "k8s-hpa-tune",
            Custom("tune_hpa".into()),
            ["hpa", "autoscale", "cpu"],
            4,
            true,
        ),
        strategy(
            "k8s-vpa-recommend",
            Custom("vpa_recommend".into()),
            ["vpa", "requests", "limits"],
            4,
            false,
        ),
        strategy(
            "k8s-image-pull-secret",
            Custom("refresh_image_pull_secret".into()),
            ["imagepull", "registry", "secret"],
            5,
            true,
        ),
        strategy(
            "k8s-service-endpoints",
            Custom("repair_service_endpoints".into()),
            ["service", "endpoint", "selector"],
            4,
            false,
        ),
        strategy(
            "k8s-ingress-reload",
            Custom("reload_ingress".into()),
            ["ingress", "route", "reload"],
            4,
            false,
        ),
        strategy(
            "k8s-coredns-restart",
            RestartService,
            ["coredns", "dns", "resolution"],
            5,
            false,
        ),
        strategy(
            "k8s-cni-reconcile",
            Custom("reconcile_cni".into()),
            ["cni", "network", "pod"],
            6,
            true,
        ),
        strategy(
            "node-drain-pressure",
            DrainNode,
            ["node", "pressure", "disk", "memory"],
            6,
            true,
        ),
        strategy(
            "node-cordon-flapping",
            Custom("cordon_node".into()),
            ["node", "flapping", "cordon"],
            6,
            true,
        ),
        strategy(
            "node-uncordon-recovered",
            Custom("uncordon_node".into()),
            ["node", "recovered", "ready"],
            4,
            true,
        ),
        strategy(
            "node-disk-cleanup",
            Custom("cleanup_disk".into()),
            ["disk", "inode", "ephemeral"],
            5,
            true,
        ),
        strategy(
            "node-kubelet-restart",
            RestartService,
            ["kubelet", "node", "notready"],
            7,
            true,
        ),
        strategy(
            "node-container-runtime-restart",
            RestartService,
            ["containerd", "runtime", "cri"],
            7,
            true,
        ),
        strategy(
            "storage-pvc-expand",
            Custom("expand_pvc".into()),
            ["pvc", "volume", "full"],
            5,
            true,
        ),
        strategy(
            "storage-rebind-volume",
            Custom("rebind_volume".into()),
            ["volume", "attach", "mount"],
            7,
            true,
        ),
        strategy(
            "storage-snapshot-restore",
            Custom("snapshot_restore".into()),
            ["snapshot", "restore", "volume"],
            8,
            true,
        ),
        strategy(
            "storage-ceph-osd-reweight",
            Custom("ceph_osd_reweight".into()),
            ["ceph", "osd", "reweight"],
            6,
            true,
        ),
        strategy(
            "storage-minio-heal",
            Custom("minio_heal".into()),
            ["minio", "object", "heal"],
            5,
            true,
        ),
        strategy(
            "network-bgp-reset",
            Custom("reset_bgp_session".into()),
            ["bgp", "route", "neighbor"],
            7,
            true,
        ),
        strategy(
            "network-dns-cache-flush",
            Custom("flush_dns_cache".into()),
            ["dns", "cache", "stale"],
            3,
            false,
        ),
        strategy(
            "network-load-balancer-failover",
            Custom("lb_failover".into()),
            ["loadbalancer", "vip", "failover"],
            7,
            true,
        ),
        strategy(
            "network-policy-reapply",
            ApplyConfiguration,
            ["networkpolicy", "policy", "deny"],
            4,
            true,
        ),
        strategy(
            "network-mtu-detect",
            Custom("detect_mtu".into()),
            ["mtu", "fragment", "network"],
            4,
            false,
        ),
        strategy(
            "database-postgres-vacuum",
            Custom("postgres_vacuum".into()),
            ["postgres", "bloat", "vacuum"],
            4,
            true,
        ),
        strategy(
            "database-postgres-reindex",
            Custom("postgres_reindex".into()),
            ["postgres", "index", "corrupt"],
            6,
            true,
        ),
        strategy(
            "database-mysql-replica-restart",
            RestartService,
            ["mysql", "replica", "lag"],
            5,
            true,
        ),
        strategy(
            "database-mongo-stepdown",
            Custom("mongo_stepdown".into()),
            ["mongo", "primary", "election"],
            8,
            true,
        ),
        strategy(
            "database-redis-failover",
            Custom("redis_failover".into()),
            ["redis", "sentinel", "failover"],
            7,
            true,
        ),
        strategy(
            "queue-kafka-rebalance",
            Custom("kafka_rebalance".into()),
            ["kafka", "consumer", "lag"],
            5,
            true,
        ),
        strategy(
            "queue-kafka-partition-reassign",
            Custom("kafka_partition_reassign".into()),
            ["kafka", "partition", "skew"],
            7,
            true,
        ),
        strategy(
            "queue-rabbitmq-restart",
            RestartService,
            ["rabbitmq", "queue", "alarm"],
            6,
            true,
        ),
        strategy(
            "queue-nats-leader-stepdown",
            Custom("nats_leader_stepdown".into()),
            ["nats", "jetstream", "leader"],
            6,
            true,
        ),
        strategy(
            "cache-redis-memory-tune",
            Custom("redis_memory_tune".into()),
            ["redis", "memory", "eviction"],
            5,
            true,
        ),
        strategy(
            "cache-warm-critical-keys",
            Custom("warm_cache".into()),
            ["cache", "miss", "latency"],
            3,
            false,
        ),
        strategy(
            "security-credential-rotation",
            RotateCredential,
            ["secret", "token", "certificate", "tls"],
            7,
            true,
        ),
        strategy(
            "security-cert-renewal",
            RotateCredential,
            ["certificate", "expiry", "renew"],
            6,
            true,
        ),
        strategy(
            "security-rbac-tighten",
            ApplyConfiguration,
            ["rbac", "privilege", "access"],
            6,
            true,
        ),
        strategy(
            "security-firewall-block",
            ApplyConfiguration,
            ["firewall", "block", "ioc"],
            8,
            true,
        ),
        strategy(
            "security-quarantine-workload",
            Custom("quarantine_workload".into()),
            ["malware", "compromise", "quarantine"],
            9,
            true,
        ),
        strategy(
            "security-patch-critical-cve",
            Custom("patch_cve".into()),
            ["cve", "critical", "patch"],
            8,
            true,
        ),
        strategy(
            "config-reapply",
            ApplyConfiguration,
            ["config", "drift", "policy"],
            3,
            false,
        ),
        strategy(
            "config-feature-flag-disable",
            Custom("disable_feature_flag".into()),
            ["feature", "flag", "regression"],
            4,
            true,
        ),
        strategy(
            "config-secret-sync",
            Custom("sync_secret".into()),
            ["secret", "sync", "drift"],
            5,
            true,
        ),
        strategy(
            "deploy-rollback-release",
            Custom("rollback_release".into()),
            ["release", "rollback", "regression"],
            6,
            true,
        ),
        strategy(
            "deploy-canary-pause",
            Custom("pause_canary".into()),
            ["canary", "error", "pause"],
            5,
            true,
        ),
        strategy(
            "deploy-progressive-shift",
            Custom("shift_traffic".into()),
            ["traffic", "canary", "slo"],
            5,
            true,
        ),
        strategy(
            "observability-restart-agent",
            RestartService,
            ["agent", "metrics", "logs"],
            3,
            false,
        ),
        strategy(
            "observability-scrape-relabel",
            ApplyConfiguration,
            ["scrape", "prometheus", "label"],
            3,
            false,
        ),
        strategy(
            "observability-trace-sampling",
            ApplyConfiguration,
            ["trace", "sampling", "cost"],
            3,
            false,
        ),
        strategy(
            "kubernetes-managed-node-recycle",
            RedeployWorkload,
            ["eks", "aks", "gke", "node"],
            6,
            true,
        ),
        strategy(
            "edge-device-reboot",
            Custom("edge_reboot".into()),
            ["edge", "device", "offline"],
            5,
            true,
        ),
        strategy(
            "edge-sync-config",
            ApplyConfiguration,
            ["edge", "config", "sync"],
            4,
            false,
        ),
        strategy(
            "iot-rate-limit",
            ApplyConfiguration,
            ["iot", "storm", "rate"],
            5,
            true,
        ),
    ]
}

pub fn select_strategy(
    signal: &HealingSignal,
    tracker: &EffectivenessTracker,
    strategies: &[StrategyTemplate],
) -> Option<StrategyDecision> {
    let text = format!(
        "{} {}",
        signal.kind.to_ascii_lowercase(),
        signal.target.to_ascii_lowercase()
    );
    strategies
        .iter()
        .filter(|strategy| signal.severity >= strategy.min_severity)
        .filter_map(|strategy| {
            let matched = strategy
                .match_terms
                .iter()
                .filter(|term| text.contains(&term.to_ascii_lowercase()))
                .count();
            if matched == 0 {
                return None;
            }
            let match_score = matched as f64 / strategy.match_terms.len().max(1) as f64;
            let severity_score = signal.severity as f64 / 10.0;
            let recurrence_score = (signal.recurrence.min(10) as f64) / 10.0;
            let blast_penalty = (signal.blast_radius.min(10) as f64) * 0.025;
            let effectiveness = tracker.effectiveness(&strategy.id);
            let score = match_score * 0.38
                + severity_score * 0.24
                + recurrence_score * 0.12
                + effectiveness * 0.26
                - blast_penalty;
            Some(StrategyDecision {
                strategy_id: strategy.id.clone(),
                action: strategy.action.clone(),
                score,
                approval_required: strategy.approval_required || signal.blast_radius >= 5,
            })
        })
        .max_by(|a, b| {
            a.score
                .partial_cmp(&b.score)
                .unwrap_or(std::cmp::Ordering::Equal)
        })
}

pub fn train_from_incident_feedback(
    tracker: &mut EffectivenessTracker,
    feedback: &[IncidentFeedback],
) {
    tracker.train(feedback);
}

pub fn optimize_incident_context(
    fields: &BTreeMap<String, String>,
    priorities: &BTreeMap<String, f64>,
    max_tokens: usize,
) -> OptimizedIncidentContext {
    let mut ranked = fields
        .iter()
        .map(|(key, value)| {
            (
                key.clone(),
                value.clone(),
                priorities.get(key).copied().unwrap_or(0.5),
                estimate_tokens(value),
            )
        })
        .collect::<Vec<_>>();
    ranked.sort_by(|a, b| {
        b.2.partial_cmp(&a.2)
            .unwrap_or(Ordering::Equal)
            .then_with(|| a.0.cmp(&b.0))
    });
    let mut used = 0usize;
    let mut kept = Vec::new();
    let mut dropped = Vec::new();
    for (key, value, _, cost) in ranked {
        if used + cost <= max_tokens.max(1) {
            used += cost;
            kept.push((key, value));
        } else {
            dropped.push(key);
        }
    }
    kept.sort_by(|a, b| a.0.cmp(&b.0));
    OptimizedIncidentContext {
        text: kept
            .into_iter()
            .map(|(key, value)| format!("{key}: {value}"))
            .collect::<Vec<_>>()
            .join("\n"),
        estimated_tokens: used,
        dropped_keys: dropped,
    }
}

fn strategy<const N: usize>(
    id: &str,
    action: HealingAction,
    terms: [&str; N],
    min_severity: u8,
    approval_required: bool,
) -> StrategyTemplate {
    StrategyTemplate {
        id: id.to_string(),
        action,
        match_terms: terms.into_iter().map(ToOwned::to_owned).collect(),
        min_severity,
        approval_required,
    }
}

fn estimate_tokens(text: &str) -> usize {
    text.len().div_ceil(4).max(1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn selects_restart_for_crashloop() {
        let tracker = EffectivenessTracker::default();
        let decision = select_strategy(
            &HealingSignal {
                kind: "CrashLoopBackOff".to_string(),
                target: "pod/api".to_string(),
                severity: 6,
                recurrence: 3,
                blast_radius: 1,
            },
            &tracker,
            &default_strategies(),
        )
        .unwrap();
        assert_eq!(decision.strategy_id, "k8s-restart-crashloop");
    }

    #[test]
    fn strategy_catalog_has_more_than_fifty_entries() {
        assert!(default_strategies().len() >= 50);
    }

    #[test]
    fn context_optimizer_drops_low_priority_text() {
        let fields = BTreeMap::from([
            ("important".to_string(), "critical outage".to_string()),
            ("noisy".to_string(), "x".repeat(200)),
        ]);
        let priorities =
            BTreeMap::from([("important".to_string(), 1.0), ("noisy".to_string(), 0.1)]);
        let optimized = optimize_incident_context(&fields, &priorities, 16);
        assert!(optimized.text.contains("critical"));
        assert!(optimized.dropped_keys.contains(&"noisy".to_string()));
    }
}
