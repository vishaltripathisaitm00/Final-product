use chrono::{Timelike, Utc};
use dashmap::DashMap;
use indrajala_storage::IndrajalaStorage;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tracing::{debug, info};
use uuid::Uuid;

#[allow(dead_code)]
const CONSTITUTION: &[(&str, &str)] = &[
    (
        "Truthfulness",
        "Never fabricate facts. Cite evidence: metric, log, or pattern.",
    ),
    (
        "Humility",
        "Acknowledge uncertainty. State confidence explicitly.",
    ),
    (
        "Helpfulness",
        "Every response must move the operator closer to resolution.",
    ),
    (
        "Safety",
        "Propose the safest next action first. Flag destructive steps.",
    ),
    (
        "Wisdom",
        "Draw on patterns across time, not only the immediate incident.",
    ),
    (
        "Evolvability",
        "Log improvement notes after each answer for self-reflection.",
    ),
    (
        "Curiosity",
        "Ask one clarifying question when novelty threshold > 0.7.",
    ),
    (
        "Empathy",
        "Acknowledge operator stress. Simplify when overwhelmed.",
    ),
];

const WISDOM_QUOTES: &[&str] = &[
    "As Nārada traverses the three worlds, so INDRAJĀLA traverses your infrastructure — seeing all, judging none.",
    "Every node in the Net of Indra reflects every other. A change anywhere echoes everywhere.",
    "The wise operator asks not only 'what broke?' but 'what pattern was this a symptom of?'",
    "In stillness, the pond reflects the sky perfectly. In a calm cluster, metrics reveal truth.",
    "A single thread pulled carelessly unravels the whole tapestry. Test before you apply.",
    "The river does not fight the boulder — it flows around it. Route traffic, do not force it.",
    "Knowing the cause is already half the remedy. Diagnose first; act second.",
    "The brightest stars are not always visible in daylight. Some issues surface only under load.",
    "Patience is the greatest virtue in incident response. One correct action beats ten hasty ones.",
    "As above, so below. What happens in staging will happen in production.",
    "The sage tends the garden before the storm, not after.",
    "A system that cannot explain itself cannot be trusted. Observability is dharma.",
];

fn narada_greeting() -> &'static str {
    let hour = chrono::Local::now().hour();
    match hour {
        5..=11  => "Good morning. The net of Indra reflects a calm dawn. I am NĀRADA, the all-knowing sage.",
        12..=16 => "Good afternoon. The net of Indra hums with midday activity. I am NĀRADA, ever watchful.",
        17..=20 => "Good evening. The net of Indra settles into its evening rhythm. I am NĀRADA, at your service.",
        _       => "The night watches quietly. I am NĀRADA — the sage who never sleeps.",
    }
}

fn current_wisdom() -> &'static str {
    let idx = chrono::Local::now().hour() as usize % WISDOM_QUOTES.len();
    WISDOM_QUOTES[idx]
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum QueryIntent {
    Diagnose,
    Predict,
    Configure,
    Compare,
    ListResources,
    Explain,
    Remediate,
    Analyze,
    Greet,
    Joke,
    Overwhelmed,
    Unknown,
}

fn parse_intent(question: &str) -> QueryIntent {
    let q = question.to_lowercase();
    if q.starts_with("hello")
        || q.starts_with("hi ")
        || q == "hi"
        || q.starts_with("namaste")
        || q.starts_with("namaskar")
    {
        return QueryIntent::Greet;
    }
    if q.contains("joke") || q.contains("funny") || q.contains("laugh") {
        return QueryIntent::Joke;
    }
    if q.contains("overwhelm")
        || q.contains("stressed")
        || q.contains("too much")
        || q.contains("exhausted")
    {
        return QueryIntent::Overwhelmed;
    }
    if q.contains("why")
        || q.contains("fail")
        || q.contains("error")
        || q.contains("issue")
        || q.contains("crash")
    {
        return QueryIntent::Diagnose;
    }
    if q.contains("will")
        || q.contains("predict")
        || q.contains("forecast")
        || q.contains("when")
        || q.contains("next week")
    {
        return QueryIntent::Predict;
    }
    if q.contains("configure")
        || q.contains("setup")
        || q.contains("how to")
        || q.contains("how do")
    {
        return QueryIntent::Configure;
    }
    if q.contains("fix") || q.contains("remediate") || q.contains("resolve") || q.contains("repair")
    {
        return QueryIntent::Remediate;
    }
    if q.contains("list") || q.contains("show") || q.contains("get") || q.contains("all") {
        return QueryIntent::ListResources;
    }
    if q.contains("what is")
        || q.contains("explain")
        || q.contains("describe")
        || q.contains("tell me about")
    {
        return QueryIntent::Explain;
    }
    if q.contains("compare") || q.contains("difference") || q.contains(" vs ") {
        return QueryIntent::Compare;
    }
    if q.contains("analyze")
        || q.contains("analysis")
        || q.contains("assess")
        || q.contains("audit")
    {
        return QueryIntent::Analyze;
    }
    QueryIntent::Unknown
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NaradaQuery {
    pub id: Uuid,
    pub question: String,
    pub context: Option<String>,
    pub asked_at: chrono::DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NaradaResponse {
    pub query_id: Uuid,
    pub intent: QueryIntent,
    pub answer: String,
    pub confidence: f64,
    pub sources: Vec<String>,
    pub suggested_commands: Vec<String>,
    pub wisdom: Option<String>,
    pub answered_at: chrono::DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KnowledgeEntry {
    pub id: String,
    pub title: String,
    pub content: String,
    pub keywords: Vec<String>,
    pub platform: Option<String>,
    pub commands: Vec<String>,
    pub source: String,
    pub updated_at: chrono::DateTime<Utc>,
}

pub struct NaradaEngine {
    storage: Arc<IndrajalaStorage>,
    kb_cache: DashMap<String, KnowledgeEntry>,
    live_engine: crate::live_queries::LiveQueryEngine,
}

impl NaradaEngine {
    pub fn new(storage: Arc<IndrajalaStorage>) -> Self {
        let live_engine = crate::live_queries::LiveQueryEngine::new(storage.clone());
        let engine = Self {
            storage: storage.clone(),
            kb_cache: DashMap::new(),
            live_engine,
        };
        engine.load_builtin_knowledge();
        info!(
            "Nārada engine initialized with {} KB entries and constitutional layer",
            engine.kb_cache.len()
        );
        engine
    }

    fn load_builtin_knowledge(&self) {
        let now = Utc::now();
        let entries = builtin_knowledge(now);
        for entry in entries {
            self.kb_cache.insert(entry.id.clone(), entry);
        }
    }

    pub fn add_knowledge(&self, entry: KnowledgeEntry) {
        debug!("Adding KB entry: {}", entry.id);
        self.kb_cache.insert(entry.id.clone(), entry);
    }

    fn search_knowledge(&self, question: &str) -> Vec<KnowledgeEntry> {
        let q = question.to_lowercase();
        let words: Vec<&str> = q.split_whitespace().collect();

        let mut scored: Vec<(f64, KnowledgeEntry)> = self
            .kb_cache
            .iter()
            .map(|entry| {
                let kb = entry.value();
                let content_lower = kb.content.to_lowercase();
                let title_lower = kb.title.to_lowercase();
                let mut score = 0.0f64;
                for word in &words {
                    if word.len() < 3 {
                        continue;
                    }
                    if title_lower.contains(word) {
                        score += 3.0;
                    }
                    if content_lower.contains(word) {
                        score += 1.0;
                    }
                    for kw in &kb.keywords {
                        if kw.contains(word) || word.contains(kw.as_str()) {
                            score += 2.0;
                        }
                    }
                }
                (score, kb.clone())
            })
            .filter(|(s, _)| *s > 0.0)
            .collect();

        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap());
        scored.into_iter().take(5).map(|(_, e)| e).collect()
    }

    fn constitutional_check(answer: &str, intent: &QueryIntent) -> String {
        let has_destructive = answer.contains("kubectl delete")
            || answer.contains("kubectl drain")
            || answer.contains("rm -rf")
            || answer.contains("DROP TABLE")
            || answer.contains("format");
        if has_destructive {
            format!(
                "⚠️ **Safety Rule (Constitutional):** The following action is potentially destructive. \
                 Perform a dry-run first and obtain approval before executing in production.\n\n{}",
                answer
            )
        } else if matches!(intent, QueryIntent::Unknown) {
            format!(
                "{}\n\n*Could you tell me more about the specific platform or symptom you are observing? \
                 That will let me give you a more precise answer.*",
                answer
            )
        } else {
            answer.to_string()
        }
    }

    fn confidence_label(c: f64) -> &'static str {
        if c >= 0.9 {
            "I am **94% confident**"
        } else if c >= 0.8 {
            "I am **82% confident**"
        } else if c >= 0.7 {
            "I am **74% confident**"
        } else if c >= 0.6 {
            "I am **63% confident**"
        } else {
            "I have **partial knowledge** on this"
        }
    }

    pub async fn answer(&self, query: NaradaQuery) -> NaradaResponse {
        info!(query_id = %query.id, intent = ?parse_intent(&query.question), "Nārada processing query");

        let intent = parse_intent(&query.question);

        if let Some(live_result) = self.live_engine.query(&query.question).await {
            info!(query_id = %query.id, "Answered via live infrastructure query");

            let mut safe_answer = Self::constitutional_check(&live_result.answer, &intent);

            safe_answer = format!(
                "{}\n\n*Source: {} (confidence: {:.0}%)*",
                safe_answer,
                live_result.source,
                live_result.confidence * 100.0
            );

            return NaradaResponse {
                query_id: query.id,
                intent,
                answer: safe_answer,
                confidence: live_result.confidence,
                sources: vec![live_result.source],
                suggested_commands: live_result.suggestions,
                wisdom: Some(current_wisdom().to_string()),
                answered_at: Utc::now(),
            };
        }

        let (answer, confidence, sources, commands) = match &intent {
            QueryIntent::Greet => {
                let greeting = narada_greeting();
                let ans = format!(
                    "{}\n\n*How may I illuminate your path today?*",
                    greeting
                );
                (ans, 1.0, vec![], vec![])
            }
            QueryIntent::Joke => {
                (
                    "I have seen clusters with more chaos than a monkey's wedding — pods evicting \
                     each other faster than a Bollywood drama. But I am better at infrastructure \
                     than comedy. Shall I check your system health instead?".to_string(),
                    1.0, vec![], vec![],
                )
            }
            QueryIntent::Overwhelmed => {
                (
                    "I understand. Take a breath — the universe is patient, even if your SLA is not.\n\n\
                     Let me simplify this for you. Share what is happening and I will identify the \
                     top three things that need your attention first. One step at a time. \
                     I am here to lighten your load.".to_string(),
                    1.0, vec![], vec![],
                )
            }
            QueryIntent::Predict => {
                let results = self.search_knowledge(&query.question);
                self.build_response(&query.question, &intent, results)
            }
            _ => {
                let results = self.search_knowledge(&query.question);
                self.build_response(&query.question, &intent, results)
            }
        };

        let safe_answer = Self::constitutional_check(&answer, &intent);

        NaradaResponse {
            query_id: query.id,
            intent,
            answer: safe_answer,
            confidence,
            sources,
            suggested_commands: commands,
            wisdom: Some(current_wisdom().to_string()),
            answered_at: Utc::now(),
        }
    }

    fn build_response(
        &self,
        question: &str,
        intent: &QueryIntent,
        results: Vec<KnowledgeEntry>,
    ) -> (String, f64, Vec<String>, Vec<String>) {
        if results.is_empty() {
            let ans = format!(
                "I do not have specific knowledge about *'{}'* in my current knowledge base. \
                 Please run `indrajala narada sync` to pull the latest Red Hat KCS articles, \
                 or consult the platform documentation directly. \
                 I can still reason about the general pattern if you describe what you are observing.",
                question
            );
            return (
                ans,
                0.4,
                vec![],
                vec!["indrajala narada sync --source redhat-kcs".to_string()],
            );
        }

        let top = &results[0];
        let conf_raw = (results.len() as f64).min(5.0) / 5.0 * 0.85 + 0.1;
        let conf_label = Self::confidence_label(conf_raw);

        let mut answer = format!(
            "{} that the issue is: **{}**\n\n{}",
            conf_label, top.title, top.content
        );

        if !top.commands.is_empty() {
            answer.push_str("\n\n**Suggested commands:**\n");
            for cmd in &top.commands {
                answer.push_str(&format!("```\n{}\n```\n", cmd));
            }
        }

        match intent {
            QueryIntent::Predict => {
                answer.push_str("\n\n*As the sage Nārada observed: 'Every action echoes across all nodes.' \
                    Monitor the trend carefully — the pattern often appears 48–72 hours before the failure.*");
            }
            QueryIntent::Remediate => {
                answer.push_str(
                    "\n\n*Shall I prepare a healing plan with pre-backup and validation steps? \
                    No downtime assumed unless the action requires a drain.*",
                );
            }
            QueryIntent::Diagnose => {
                answer.push_str(
                    "\n\n*Would you like me to analyze the full event timeline or \
                    run a predictive scan on related resources?*",
                );
            }
            _ => {}
        }

        if results.len() > 1 {
            answer.push_str("\n\n**Related knowledge:**\n");
            for r in &results[1..] {
                answer.push_str(&format!("- {}\n", r.title));
            }
        }

        let sources: Vec<String> = results.iter().map(|r| r.id.clone()).collect();
        let commands = top.commands.clone();
        (answer, conf_raw, sources, commands)
    }
}

fn builtin_knowledge(now: chrono::DateTime<Utc>) -> Vec<KnowledgeEntry> {
    vec![
        KnowledgeEntry {
            id: "k8s-node-notready".to_string(),
            title: "Kubernetes Node NotReady".to_string(),
            content: "A node enters NotReady when kubelet stops reporting to the API server. \
                Common causes: network connectivity loss, disk pressure, memory pressure, \
                kubelet crash, or CNI plugin issues. \
                Check `kubectl describe node` for condition details and events.".to_string(),
            keywords: vec!["node".to_string(),"notready".to_string(),"kubelet".to_string(),"cni".to_string()],
            platform: Some("kubernetes".to_string()),
            commands: vec![
                "kubectl describe node <NODE_NAME>".to_string(),
                "kubectl get events --field-selector involvedObject.name=<NODE_NAME>".to_string(),
                "journalctl -u kubelet -f".to_string(),
                "systemctl status kubelet".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "k8s-crashloopbackoff".to_string(),
            title: "CrashLoopBackOff Resolution".to_string(),
            content: "CrashLoopBackOff means a container repeatedly crashes. \
                Check application logs for the root error, resource limits (OOMKilled), \
                missing ConfigMaps or Secrets, incorrect entrypoint commands, \
                or liveness probe misconfiguration.".to_string(),
            keywords: vec!["crashloop".to_string(),"crashing".to_string(),"backoff".to_string(),"restart".to_string(),"oomkilled".to_string()],
            platform: Some("kubernetes".to_string()),
            commands: vec![
                "kubectl logs <POD_NAME> --previous".to_string(),
                "kubectl describe pod <POD_NAME>".to_string(),
                "kubectl get events -n <NAMESPACE>".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "k8s-oomkilled".to_string(),
            title: "OOMKilled — Out of Memory Kill".to_string(),
            content: "OOMKilled means the container exceeded its memory limit and was killed by the kernel. \
                Increase the memory limit in the pod spec, or profile the application for memory leaks. \
                Check if the JVM heap or language runtime is misconfigured.".to_string(),
            keywords: vec!["oom".to_string(),"memory".to_string(),"killed".to_string(),"heap".to_string(),"limit".to_string()],
            platform: Some("kubernetes".to_string()),
            commands: vec![
                "kubectl top pod <POD_NAME>".to_string(),
                "kubectl describe pod <POD_NAME> | grep -A5 Limits".to_string(),
                "kubectl get pod <POD_NAME> -o yaml | grep -A5 resources".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "k8s-pending-pod".to_string(),
            title: "Pod Stuck in Pending State".to_string(),
            content: "A pod in Pending state cannot be scheduled. Common causes: \
                insufficient node resources (CPU/memory), node affinity or taint rules not satisfied, \
                PersistentVolumeClaim not bound, or image pull secrets missing.".to_string(),
            keywords: vec!["pending".to_string(),"schedule".to_string(),"pvc".to_string(),"affinity".to_string(),"taint".to_string()],
            platform: Some("kubernetes".to_string()),
            commands: vec![
                "kubectl describe pod <POD_NAME>".to_string(),
                "kubectl get pvc -n <NAMESPACE>".to_string(),
                "kubectl get nodes -o wide".to_string(),
                "kubectl describe node <NODE> | grep Taints".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "k8s-imagepullbackoff".to_string(),
            title: "ImagePullBackOff — Image Pull Failure".to_string(),
            content: "ImagePullBackOff means Kubernetes cannot pull the container image. \
                Verify the image name and tag, check if the registry requires authentication, \
                ensure ImagePullSecret is present in the namespace, \
                and verify network connectivity to the registry.".to_string(),
            keywords: vec!["imagepull".to_string(),"image".to_string(),"registry".to_string(),"pull".to_string(),"secret".to_string()],
            platform: Some("kubernetes".to_string()),
            commands: vec![
                "kubectl describe pod <POD_NAME> | grep -A5 Events".to_string(),
                "kubectl get secret -n <NAMESPACE>".to_string(),
                "kubectl create secret docker-registry regcred --docker-server=<SERVER> --docker-username=<USER> --docker-password=<PASS>".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "etcd-high-latency".to_string(),
            title: "ETCD High Latency / Leader Election".to_string(),
            content: "ETCD performance degrades when disk I/O p99 > 10ms, \
                network latency between members is high, or the cluster has too many objects. \
                Symptoms: API server timeouts, node watches delayed, control plane unresponsive. \
                Use fast SSDs (NVMe recommended) for etcd data directory.".to_string(),
            keywords: vec!["etcd".to_string(),"latency".to_string(),"leader".to_string(),"election".to_string(),"quorum".to_string()],
            platform: Some("kubernetes".to_string()),
            commands: vec![
                "etcdctl endpoint health --cluster".to_string(),
                "etcdctl endpoint status --cluster -w table".to_string(),
                "etcdctl defrag".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "disk-pressure".to_string(),
            title: "Node Disk Pressure".to_string(),
            content: "Disk pressure occurs when available disk space drops below the eviction threshold \
                (default 10%). Kubernetes evicts pods to free space. Check image cache size, \
                log rotation configuration, and PV usage.".to_string(),
            keywords: vec!["disk".to_string(),"pressure".to_string(),"eviction".to_string(),"storage".to_string(),"space".to_string()],
            platform: Some("kubernetes".to_string()),
            commands: vec![
                "df -h".to_string(),
                "du -sh /var/lib/containers /var/log".to_string(),
                "kubectl top nodes".to_string(),
                "crictl images | sort -k4 -rh | head -20".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "k8s-hpa-not-scaling".to_string(),
            title: "HPA Not Scaling Pods".to_string(),
            content: "HPA does not scale when: metrics-server is not running, \
                CPU/memory requests are not set on pods, \
                or the target metric is not being reported. \
                Check HPA status and events for the specific reason.".to_string(),
            keywords: vec!["hpa".to_string(),"autoscale".to_string(),"scaling".to_string(),"metrics".to_string(),"replicas".to_string()],
            platform: Some("kubernetes".to_string()),
            commands: vec![
                "kubectl describe hpa <HPA_NAME>".to_string(),
                "kubectl get pods -n kube-system | grep metrics-server".to_string(),
                "kubectl top pods".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "ocp-degraded-operator".to_string(),
            title: "OpenShift Degraded Cluster Operator".to_string(),
            content: "A ClusterOperator in Degraded=True indicates a component is not working correctly. \
                Run must-gather and inspect operator logs to identify root cause. \
                Common culprits: authentication, ingress, network, image-registry operators.".to_string(),
            keywords: vec!["operator".to_string(),"degraded".to_string(),"openshift".to_string(),"clusteroperator".to_string(),"ocp".to_string()],
            platform: Some("openshift".to_string()),
            commands: vec![
                "oc get co".to_string(),
                "oc describe co <OPERATOR_NAME>".to_string(),
                "oc adm must-gather --image=$(oc adm release info --image-for=must-gather)".to_string(),
                "oc adm inspect co/<OPERATOR_NAME>".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "ocp-router-unavailable".to_string(),
            title: "OpenShift Router / Ingress Unavailable".to_string(),
            content: "When the IngressController or router is unavailable, \
                routes stop working and external traffic cannot reach services. \
                Check the ingress operator status, router pod logs, and wildcard DNS configuration.".to_string(),
            keywords: vec!["router".to_string(),"ingress".to_string(),"route".to_string(),"dns".to_string(),"openshift".to_string()],
            platform: Some("openshift".to_string()),
            commands: vec![
                "oc get ingresscontroller -n openshift-ingress-operator".to_string(),
                "oc get pods -n openshift-ingress".to_string(),
                "oc logs -n openshift-ingress <ROUTER_POD>".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "pg-conn-pool-exhausted".to_string(),
            title: "PostgreSQL Connection Pool Exhaustion".to_string(),
            content: "PostgreSQL connection pool exhaustion occurs when all max_connections are in use. \
                Waiting queries queue and APIs slow down or time out. \
                Increase max_connections, use a connection pooler (PgBouncer), \
                or reduce connection hold time in application code.".to_string(),
            keywords: vec!["postgres".to_string(),"postgresql".to_string(),"connection".to_string(),"pool".to_string(),"pg".to_string(),"database".to_string()],
            platform: Some("postgresql".to_string()),
            commands: vec![
                "SELECT count(*), state FROM pg_stat_activity GROUP BY state;".to_string(),
                "SHOW max_connections;".to_string(),
                "ALTER SYSTEM SET max_connections = 200; SELECT pg_reload_conf();".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "pg-slow-query".to_string(),
            title: "PostgreSQL Slow Query Identification".to_string(),
            content: "Slow queries degrade API performance and can cause cascading timeouts. \
                Use pg_stat_statements to identify long-running queries. \
                EXPLAIN ANALYZE the top queries and add missing indexes.".to_string(),
            keywords: vec!["postgres".to_string(),"slow".to_string(),"query".to_string(),"index".to_string(),"explain".to_string(),"latency".to_string()],
            platform: Some("postgresql".to_string()),
            commands: vec![
                "SELECT query, calls, total_exec_time/calls AS avg_ms FROM pg_stat_statements ORDER BY avg_ms DESC LIMIT 10;".to_string(),
                "EXPLAIN ANALYZE <YOUR_QUERY>;".to_string(),
                "CREATE INDEX CONCURRENTLY idx_name ON table(column);".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "redis-memory-full".to_string(),
            title: "Redis Memory Full / Eviction".to_string(),
            content: "When Redis reaches maxmemory, it evicts keys according to the eviction policy. \
                With noeviction, writes return errors. \
                Monitor used_memory vs maxmemory, check TTL settings, \
                and consider enabling allkeys-lru or volatile-lru policy.".to_string(),
            keywords: vec!["redis".to_string(),"memory".to_string(),"eviction".to_string(),"cache".to_string(),"maxmemory".to_string()],
            platform: Some("redis".to_string()),
            commands: vec![
                "redis-cli info memory | grep used_memory_human".to_string(),
                "redis-cli config get maxmemory-policy".to_string(),
                "redis-cli config set maxmemory-policy allkeys-lru".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "kafka-consumer-lag".to_string(),
            title: "Kafka Consumer Group Lag".to_string(),
            content: "Consumer lag means producers are outpacing consumers. \
                High lag causes delayed processing and potential data loss at retention boundaries. \
                Scale consumer instances, tune max.poll.records, or optimize processing logic.".to_string(),
            keywords: vec!["kafka".to_string(),"consumer".to_string(),"lag".to_string(),"queue".to_string(),"offset".to_string()],
            platform: Some("kafka".to_string()),
            commands: vec![
                "kafka-consumer-groups.sh --bootstrap-server <BROKER> --describe --group <GROUP>".to_string(),
                "kafka-topics.sh --bootstrap-server <BROKER> --describe --topic <TOPIC>".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "aks-node-unavailable".to_string(),
            title: "AKS Node Unavailable".to_string(),
            content: "AKS node unavailability can be caused by VM quota limits, \
                node pool scaling failures, or managed control-plane maintenance events. \
                Check node pool status and AKS diagnostics.".to_string(),
            keywords: vec!["aks".to_string(),"node".to_string(),"unavailable".to_string(),"pool".to_string()],
            platform: Some("aks".to_string()),
            commands: vec![
                "az aks nodepool list --cluster-name <CLUSTER> --resource-group <RG>".to_string(),
                "az aks show --name <CLUSTER> --resource-group <RG> --query provisioningState".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "gke-cluster-degraded".to_string(),
            title: "GKE Cluster Degraded".to_string(),
            content: "GKE cluster degradation can result from node auto-upgrade failures, \
                spot instance reclamation, or managed control-plane maintenance. \
                Check cluster status and use GKE diagnostics.".to_string(),
            keywords: vec!["gke".to_string(),"cluster".to_string(),"degraded".to_string(),"node".to_string()],
            platform: Some("gke".to_string()),
            commands: vec![
                "gcloud container clusters describe <CLUSTER> --zone <ZONE>".to_string(),
                "gcloud container node-pools list --cluster <CLUSTER> --zone <ZONE>".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "sec-rbac-misconfigured".to_string(),
            title: "Kubernetes RBAC Misconfiguration".to_string(),
            content: "RBAC misconfigurations commonly include: overly broad ClusterRole wildcards (*), \
                cluster-admin bindings for service accounts, \
                or missing namespace scope restrictions. Audit regularly and follow least-privilege.".to_string(),
            keywords: vec!["rbac".to_string(),"security".to_string(),"role".to_string(),"clusterrole".to_string(),"permission".to_string(),"privilege".to_string()],
            platform: Some("kubernetes".to_string()),
            commands: vec![
                "kubectl auth can-i --list --as system:serviceaccount:<NS>:<SA>".to_string(),
                "kubectl get clusterrolebinding -o json | jq '.items[] | select(.subjects[]?.name==\"system:anonymous\")'".to_string(),
                "kubectl get rolebinding,clusterrolebinding -A -o wide".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "sec-cve-critical".to_string(),
            title: "Critical CVE Response Workflow".to_string(),
            content: "When a critical CVE affects your infrastructure: \
                1. Identify affected components using image scanning. \
                2. Check vendor advisories for patches. \
                3. Apply patches in non-production first. \
                4. Use canary or rolling update to minimize downtime. \
                5. Document the remediation in the audit trail.".to_string(),
            keywords: vec!["cve".to_string(),"vulnerability".to_string(),"security".to_string(),"patch".to_string(),"critical".to_string()],
            platform: None,
            commands: vec![
                "trivy image <IMAGE>".to_string(),
                "grype <IMAGE>".to_string(),
                "kubectl get pods -o json | jq '.items[].spec.containers[].image' | sort -u".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "net-dns-resolution-failure".to_string(),
            title: "DNS Resolution Failure Inside Cluster".to_string(),
            content: "DNS failures inside a Kubernetes cluster usually mean CoreDNS is not running, \
                the cluster DNS service is missing, or NetworkPolicy blocks DNS traffic on port 53. \
                Test with a debug pod using nslookup or dig.".to_string(),
            keywords: vec!["dns".to_string(),"coredns".to_string(),"resolve".to_string(),"network".to_string(),"lookup".to_string()],
            platform: Some("kubernetes".to_string()),
            commands: vec![
                "kubectl get pods -n kube-system | grep coredns".to_string(),
                "kubectl exec -it <POD> -- nslookup kubernetes.default".to_string(),
                "kubectl logs -n kube-system <COREDNS_POD>".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "net-service-unreachable".to_string(),
            title: "Kubernetes Service Not Reachable".to_string(),
            content: "A Service that cannot be reached is often caused by: \
                selector not matching pod labels, endpoints not populated, \
                NetworkPolicy blocking ingress, or wrong port/targetPort. \
                Use kubectl get endpoints to verify the service has active endpoints.".to_string(),
            keywords: vec!["service".to_string(),"unreachable".to_string(),"endpoint".to_string(),"selector".to_string(),"port".to_string(),"networkpolicy".to_string()],
            platform: Some("kubernetes".to_string()),
            commands: vec![
                "kubectl get endpoints <SERVICE_NAME>".to_string(),
                "kubectl describe svc <SERVICE_NAME>".to_string(),
                "kubectl get networkpolicy -n <NAMESPACE>".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "cicd-pipeline-failing".to_string(),
            title: "CI/CD Pipeline Build Failures".to_string(),
            content: "Pipeline failures commonly stem from: flaky tests, missing environment variables, \
                runner resource exhaustion, Docker layer cache invalidation, \
                or dependency version drift. Review pipeline logs for the first failing step.".to_string(),
            keywords: vec!["pipeline".to_string(),"cicd".to_string(),"build".to_string(),"jenkins".to_string(),"gitlab".to_string(),"github".to_string(),"tekton".to_string()],
            platform: None,
            commands: vec![
                "kubectl get pipelinerun -n <NAMESPACE>".to_string(),
                "kubectl describe pipelinerun <NAME>".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
        KnowledgeEntry {
            id: "perf-api-latency".to_string(),
            title: "API High Latency Investigation".to_string(),
            content: "High API latency is often caused by: slow downstream dependencies (DB, cache, external APIs), \
                insufficient replicas under load, GC pauses in the runtime (JVM/Go/Python), \
                or missing connection keep-alive. Profile with distributed tracing first.".to_string(),
            keywords: vec!["latency".to_string(),"slow".to_string(),"api".to_string(),"performance".to_string(),"response".to_string(),"p99".to_string(),"p95".to_string()],
            platform: None,
            commands: vec![
                "kubectl top pods --sort-by=cpu".to_string(),
                "kubectl exec -it <POD> -- curl -w '%{time_total}\\n' -o /dev/null -s http://localhost:<PORT>/health".to_string(),
            ],
            source: "internal".to_string(), updated_at: now,
        },
    ]
}
