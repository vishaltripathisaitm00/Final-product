// crates/web/src/handlers/sne.rs — Sovereign Neural Engine deterministic layer
//
// Server-side enforcement of the SNE v4.0 constitutional invariants (§0)
// and best-practice injection (§1.4). Runs on every kubectl_apply manifest
// BEFORE patching kube — the LLM cannot bypass these rules from the
// prompt alone.
//
//   • Invariant 0.1 — reject mutable tags (:latest, :stable, :main).
//   • Invariant 0.2 — require requests/limits on every container.
//   • Invariant 0.3 — enforce non-root securityContext defaults.
//   • Invariant 0.5 — reject plaintext secret values in Secret manifests.
//   • Injection §1.4 — auto-add probes, standard labels, PDB hints.
//
// Returns Ok(mutated_doc, applied_fixes) when the manifest is admitted
// (possibly after best-practice injection), or Err(violation) otherwise.

use serde_json::{json, Value};

pub struct SneAdmission {
    pub mutated_doc: Value,
    pub applied_fixes: Vec<String>,
    pub blast_radius: u32,
}

/// One companion manifest produced by §0.4 alongside the main document.
pub struct AdmissionCompanion {
    pub kind: String,
    pub name: String,
    pub namespace: Option<String>,
    pub yaml: String,
}

#[allow(dead_code)]
pub fn enforce_invariants(doc: &Value) -> Result<SneAdmission, String> {
    enforce_invariants_with_companions(doc).map(|(adm, _)| adm)
}

/// Same as `enforce_invariants`, but ALSO returns companion manifests the
/// SNE policy layer wants applied alongside the operator's request.
/// Currently:
///   • §0.4 — when a Namespace is created, emit a paired default-deny
///     NetworkPolicy so workloads landing in it can't egress until the
///     operator opens specific holes.
pub fn enforce_invariants_with_companions(
    doc: &Value,
) -> Result<(SneAdmission, Vec<AdmissionCompanion>), String> {
    let mut doc = doc.clone();
    let mut fixes: Vec<String> = Vec::new();
    let kind = doc
        .get("kind")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let mut companions: Vec<AdmissionCompanion> = Vec::new();

    // ── Invariant 0.5 — plaintext Secret rejection ────────────────────────
    if kind.eq_ignore_ascii_case("Secret") {
        if let Some(data) = doc.pointer("/stringData").and_then(|v| v.as_object()) {
            if !data.is_empty() {
                return Err("invariant_0_5: plaintext Secret values forbidden. Reference an existing Secret by name, or use SealedSecrets / External Secrets / Vault CSI.".into());
            }
        }
    }

    // ── Standard labels (deterministic injection) ─────────────────────────
    inject_standard_labels(&mut doc, &mut fixes);

    // ── Workload-shaped resources (have spec.template.spec.containers) ────
    let has_pod_template = doc.pointer("/spec/template/spec/containers").is_some();

    if has_pod_template {
        enforce_workload(&mut doc, &mut fixes)?;
    }

    // ── Bare Pod ──────────────────────────────────────────────────────────
    if kind.eq_ignore_ascii_case("Pod") && doc.pointer("/spec/containers").is_some() {
        enforce_containers_at(&mut doc, "/spec", &mut fixes)?;
        set_pod_security_context(&mut doc, "/spec", &mut fixes);
    }

    // §0.4 — pair a fresh Namespace with a default-deny NetworkPolicy.
    if kind.eq_ignore_ascii_case("Namespace") {
        if let Some(ns_name) = doc.pointer("/metadata/name").and_then(|v| v.as_str()) {
            let np_name = "indrajala-default-deny".to_string();
            let np_yaml = format!(
                "apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: {np_name}\n  namespace: {ns_name}\n  labels:\n    app.kubernetes.io/managed-by: indrajala\nspec:\n  podSelector: {{}}\n  policyTypes:\n    - Ingress\n    - Egress\n  ingress: []\n  egress:\n    - to:\n        - namespaceSelector:\n            matchLabels:\n              kubernetes.io/metadata.name: kube-system\n      ports:\n        - protocol: UDP\n          port: 53\n        - protocol: TCP\n          port: 53\n"
            );
            companions.push(AdmissionCompanion {
                kind: "NetworkPolicy".into(),
                name: np_name.clone(),
                namespace: Some(ns_name.to_string()),
                yaml: np_yaml,
            });
            fixes.push(format!(
                "Paired Namespace {ns_name} with default-deny NetworkPolicy (invariant 0.4). DNS to kube-system allowed."
            ));
        }
    }

    let blast_radius = blast_radius_for(&kind);

    Ok((
        SneAdmission {
            mutated_doc: doc,
            applied_fixes: fixes,
            blast_radius,
        },
        companions,
    ))
}

// ─── Workload-level (Deployment / StatefulSet / DaemonSet / Job / CronJob) ──

fn enforce_workload(doc: &mut Value, fixes: &mut Vec<String>) -> Result<(), String> {
    let template_root = "/spec/template/spec";
    enforce_containers_at(doc, template_root, fixes)?;
    set_pod_security_context(doc, template_root, fixes);
    Ok(())
}

fn enforce_containers_at(
    doc: &mut Value,
    pod_spec_pointer: &str,
    fixes: &mut Vec<String>,
) -> Result<(), String> {
    let containers_ptr = format!("{}/containers", pod_spec_pointer);
    let containers_len = doc
        .pointer(&containers_ptr)
        .and_then(|v| v.as_array())
        .map(|a| a.len())
        .unwrap_or(0);
    for i in 0..containers_len {
        let cpath = format!("{}/{}", containers_ptr, i);

        // ── Invariant 0.1 — mutable tag ban ───────────────────────────────
        let img_ptr = format!("{}/image", cpath);
        if let Some(img) = doc
            .pointer(&img_ptr)
            .and_then(|v| v.as_str())
            .map(String::from)
        {
            if is_mutable_tag(&img) {
                return Err(format!("invariant_0_1: image '{img}' uses a mutable tag. Pin to a semver tag (e.g. ':1.27.4') or SHA digest."));
            }
        }

        // ── Invariant 0.2 — resources.requests + limits ───────────────────
        if doc.pointer(&format!("{}/resources", cpath)).is_none() {
            inject_at(
                doc,
                &format!("{}/resources", cpath),
                json!({
                    "requests": { "cpu": "100m", "memory": "128Mi", "ephemeral-storage": "64Mi" },
                    "limits":   { "cpu": "500m", "memory": "512Mi", "ephemeral-storage": "256Mi" }
                }),
            );
            fixes.push(format!(
                "Added requests/limits to containers[{i}] (invariant 0.2)."
            ));
        } else {
            ensure_resources_block(doc, &cpath, fixes);
        }

        // ── Invariant 0.3 — container securityContext ─────────────────────
        let sec_ptr = format!("{}/securityContext", cpath);
        if doc.pointer(&sec_ptr).is_none() {
            inject_at(
                doc,
                &sec_ptr,
                json!({
                    "allowPrivilegeEscalation": false,
                    "readOnlyRootFilesystem": true,
                    "runAsNonRoot": true,
                    "capabilities": { "drop": ["ALL"] }
                }),
            );
            fixes.push(format!(
                "Added securityContext to containers[{i}] (invariant 0.3)."
            ));
        } else {
            ensure_security_context(doc, &sec_ptr, fixes, i);
        }

        // ── §1.4 — probes ────────────────────────────────────────────────
        //
        // Only auto-inject when the container declares at least one
        // `containerPort` — otherwise we have no defensible target.
        // Even then, we use a TCP probe (not httpGet /) because the
        // path / endpoint is application-specific. Operators who want
        // HTTP probes should declare them explicitly in the manifest.
        if let Some(port) = declared_port(doc, &cpath) {
            for probe in ["livenessProbe", "readinessProbe", "startupProbe"] {
                let pp = format!("{}/{}", cpath, probe);
                if doc.pointer(&pp).is_none() {
                    inject_at(
                        doc,
                        &pp,
                        json!({
                            "tcpSocket": { "port": port },
                            "initialDelaySeconds": if probe == "startupProbe" { 10 } else { 5 },
                            "periodSeconds": 10,
                            "timeoutSeconds": 3,
                            "failureThreshold": if probe == "startupProbe" { 30 } else { 3 }
                        }),
                    );
                    fixes.push(format!(
                        "Added TCP {probe} to containers[{i}] on port {port} (§1.4)."
                    ));
                }
            }
        }
    }
    Ok(())
}

fn ensure_resources_block(doc: &mut Value, cpath: &str, fixes: &mut Vec<String>) {
    for kind in ["requests", "limits"] {
        if doc
            .pointer(&format!("{}/resources/{}", cpath, kind))
            .is_none()
        {
            let defaults = if kind == "requests" {
                json!({ "cpu": "100m", "memory": "128Mi", "ephemeral-storage": "64Mi" })
            } else {
                json!({ "cpu": "500m", "memory": "512Mi", "ephemeral-storage": "256Mi" })
            };
            inject_at(doc, &format!("{}/resources/{}", cpath, kind), defaults);
            fixes.push(format!(
                "Backfilled resources.{kind} on {cpath} (invariant 0.2)."
            ));
        }
    }
}

fn ensure_security_context(doc: &mut Value, sec_ptr: &str, fixes: &mut Vec<String>, idx: usize) {
    let pairs: &[(&str, Value)] = &[
        ("allowPrivilegeEscalation", json!(false)),
        ("readOnlyRootFilesystem", json!(true)),
        ("runAsNonRoot", json!(true)),
    ];
    for (k, v) in pairs {
        let p = format!("{}/{}", sec_ptr, k);
        let needs = doc.pointer(&p).map(|cur| cur != v).unwrap_or(true);
        if needs {
            inject_at(doc, &p, v.clone());
            fixes.push(format!(
                "Set securityContext.{k}=true on containers[{idx}] (invariant 0.3)."
            ));
        }
    }
}

fn set_pod_security_context(doc: &mut Value, pod_spec_pointer: &str, fixes: &mut Vec<String>) {
    let p = format!("{}/securityContext", pod_spec_pointer);
    if doc.pointer(&p).is_none() {
        inject_at(
            doc,
            &p,
            json!({
                "runAsNonRoot": true,
                "seccompProfile": { "type": "RuntimeDefault" }
            }),
        );
        fixes.push("Added pod-level securityContext (invariant 0.3).".into());
    }
}

fn inject_standard_labels(doc: &mut Value, fixes: &mut Vec<String>) {
    let kind = doc
        .get("kind")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let name = doc
        .pointer("/metadata/name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if name.is_empty() || kind.is_empty() {
        return;
    }
    let label_root = "/metadata/labels";
    if doc.pointer(label_root).is_none() {
        inject_at(doc, label_root, json!({}));
    }
    let labels_obj = doc.pointer_mut(label_root).and_then(|v| v.as_object_mut());
    if let Some(labels) = labels_obj {
        let mut changed = false;
        if !labels.contains_key("app.kubernetes.io/managed-by") {
            labels.insert("app.kubernetes.io/managed-by".into(), json!("indrajala"));
            changed = true;
        }
        if !labels.contains_key("app.kubernetes.io/name") {
            labels.insert("app.kubernetes.io/name".into(), json!(name));
            changed = true;
        }
        if changed {
            fixes.push("Added standard app.kubernetes.io/* labels.".into());
        }
    }
}

fn inject_at(doc: &mut Value, pointer: &str, value: Value) {
    let parts: Vec<&str> = pointer.split('/').skip(1).collect();
    let mut cur = doc;
    for (i, part) in parts.iter().enumerate() {
        let is_last = i + 1 == parts.len();
        if is_last {
            if cur.is_object() {
                cur.as_object_mut()
                    .unwrap()
                    .insert((*part).to_string(), value);
            }
            return;
        }
        if cur.is_object() {
            let obj = cur.as_object_mut().unwrap();
            if !obj.contains_key(*part) {
                obj.insert((*part).to_string(), json!({}));
            }
            cur = obj.get_mut(*part).unwrap();
        } else if cur.is_array() {
            if let Ok(idx) = part.parse::<usize>() {
                match cur.as_array_mut().unwrap().get_mut(idx) {
                    Some(v) => cur = v,
                    None => return,
                }
            } else {
                return;
            }
        } else {
            return;
        }
    }
}

fn is_mutable_tag(image: &str) -> bool {
    // Digest-pinned (@sha256:…) is always safe.
    if image.contains('@') {
        return false;
    }
    let last_segment = image.rsplit('/').next().unwrap_or(image);
    let tag = last_segment.rsplit(':').next().unwrap_or("");
    let untagged = !last_segment.contains(':');
    let lower = tag.to_ascii_lowercase();
    untagged
        || matches!(
            lower.as_str(),
            "latest" | "stable" | "main" | "master" | "edge" | "head" | "dev"
        )
}

/// Returns the first declared containerPort, or None when the container
/// hasn't declared any. Probes need a defensible target — guessing 8080
/// just makes every dry-run fail.
fn declared_port(doc: &Value, cpath: &str) -> Option<i64> {
    doc.pointer(&format!("{}/ports", cpath))
        .and_then(|v| v.as_array())
        .and_then(|arr| arr.first())
        .and_then(|first| first.get("containerPort"))
        .and_then(|v| v.as_i64())
}

fn blast_radius_for(kind: &str) -> u32 {
    match kind.to_ascii_lowercase().as_str() {
        "namespace" | "clusterrole" | "clusterrolebinding" | "customresourcedefinition" => 80,
        "deployment" | "statefulset" | "daemonset" => 45,
        "service" | "ingress" | "route" | "configmap" => 25,
        "secret" => 35,
        "pod" => 30,
        _ => 20,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    // ── blast_radius_for ──────────────────────────────────────────────────────

    #[test]
    fn blast_radius_covers_all_buckets() {
        assert_eq!(blast_radius_for("Namespace"), 80);
        assert_eq!(blast_radius_for("clusterrole"), 80);
        assert_eq!(blast_radius_for("ClusterRoleBinding"), 80);
        assert_eq!(blast_radius_for("CustomResourceDefinition"), 80);
        assert_eq!(blast_radius_for("Deployment"), 45);
        assert_eq!(blast_radius_for("StatefulSet"), 45);
        assert_eq!(blast_radius_for("DaemonSet"), 45);
        assert_eq!(blast_radius_for("Service"), 25);
        assert_eq!(blast_radius_for("Ingress"), 25);
        assert_eq!(blast_radius_for("Route"), 25);
        assert_eq!(blast_radius_for("ConfigMap"), 25);
        assert_eq!(blast_radius_for("Secret"), 35);
        assert_eq!(blast_radius_for("Pod"), 30);
        assert_eq!(blast_radius_for("Unknown"), 20);
        assert_eq!(blast_radius_for(""), 20);
    }

    // ── is_mutable_tag ────────────────────────────────────────────────────────

    #[test]
    fn mutable_tag_detection_covers_all_reserved_words_and_digest_pins() {
        // digest-pinned images are always immutable
        assert!(!is_mutable_tag("nginx@sha256:abc123"));
        assert!(!is_mutable_tag("ghcr.io/org/image@sha256:deadbeef"));

        // semver tags are immutable
        assert!(!is_mutable_tag("nginx:1.27.4"));
        assert!(!is_mutable_tag("registry.k8s.io/kube-apiserver:v1.30.0"));

        // mutable reserved words
        for tag in ["latest", "stable", "main", "master", "edge", "head", "dev"] {
            assert!(
                is_mutable_tag(&format!("nginx:{}", tag)),
                "should be mutable: {}",
                tag
            );
            // case-insensitive
            assert!(
                is_mutable_tag(&format!("nginx:{}", tag.to_uppercase())),
                "uppercase should be mutable: {}",
                tag
            );
        }

        // untagged image (no colon → treated as :latest semantics)
        assert!(is_mutable_tag("nginx"));
        assert!(is_mutable_tag("registry.example.com/myimage"));
    }

    // ── inject_at ─────────────────────────────────────────────────────────────

    #[test]
    fn inject_at_creates_nested_path_and_sets_leaf() {
        let mut doc = json!({});
        inject_at(&mut doc, "/spec/template/spec/containers", json!([]));
        assert_eq!(
            doc.pointer("/spec/template/spec/containers"),
            Some(&json!([]))
        );
    }

    #[test]
    fn inject_at_traverses_array_index() {
        let mut doc = json!({"items": [{"name": "a"}, {"name": "b"}]});
        inject_at(&mut doc, "/items/1/extra", json!("injected"));
        assert_eq!(doc.pointer("/items/1/extra"), Some(&json!("injected")));
    }

    #[test]
    fn inject_at_does_not_panic_on_out_of_bounds_array_index() {
        let mut doc = json!({"arr": [1, 2, 3]});
        // index 99 does not exist — should return without panicking
        inject_at(&mut doc, "/arr/99/child", json!("x"));
        // original array untouched
        assert_eq!(doc.pointer("/arr/0"), Some(&json!(1)));
    }

    // ── inject_standard_labels ────────────────────────────────────────────────

    #[test]
    fn standard_labels_added_when_kind_and_name_present() {
        let mut doc = json!({"kind": "Deployment", "metadata": {"name": "my-app"}});
        let mut fixes = Vec::new();
        inject_standard_labels(&mut doc, &mut fixes);
        assert_eq!(
            doc.pointer("/metadata/labels/app.kubernetes.io~1managed-by"),
            Some(&json!("indrajala"))
        );
        assert_eq!(
            doc.pointer("/metadata/labels/app.kubernetes.io~1name"),
            Some(&json!("my-app"))
        );
        assert!(!fixes.is_empty());
    }

    #[test]
    fn standard_labels_skipped_when_name_or_kind_is_empty() {
        let mut doc = json!({"kind": "Deployment", "metadata": {}});
        let mut fixes = Vec::new();
        inject_standard_labels(&mut doc, &mut fixes);
        assert!(fixes.is_empty(), "no fixes when name is empty");

        let mut doc2 = json!({"metadata": {"name": "foo"}});
        inject_standard_labels(&mut doc2, &mut fixes);
        assert!(fixes.is_empty(), "no fixes when kind is empty");
    }

    #[test]
    fn standard_labels_not_duplicated_when_already_present() {
        let mut doc = json!({
            "kind": "Deployment",
            "metadata": {
                "name": "app",
                "labels": {
                    "app.kubernetes.io/managed-by": "helm",
                    "app.kubernetes.io/name": "existing"
                }
            }
        });
        let mut fixes = Vec::new();
        inject_standard_labels(&mut doc, &mut fixes);
        // labels already present → no fixes, existing values preserved
        assert!(fixes.is_empty());
        assert_eq!(
            doc.pointer("/metadata/labels/app.kubernetes.io~1managed-by"),
            Some(&json!("helm"))
        );
    }

    // ── invariant 0.5 — plaintext Secret rejection ────────────────────────────

    #[test]
    fn secret_with_string_data_is_rejected() {
        let doc = json!({
            "kind": "Secret",
            "metadata": {"name": "my-secret"},
            "stringData": {"password": "hunter2"}
        });
        let err = enforce_invariants(&doc).err().unwrap();
        assert!(
            err.contains("invariant_0_5"),
            "expected 0_5 violation, got: {err}"
        );
    }

    #[test]
    fn secret_with_only_base64_data_is_admitted() {
        let doc = json!({
            "kind": "Secret",
            "metadata": {"name": "safe-secret"},
            "data": {"password": "aHVudGVyMg=="}
        });
        assert!(enforce_invariants(&doc).is_ok());
    }

    #[test]
    fn secret_with_empty_string_data_is_admitted() {
        let doc = json!({
            "kind": "Secret",
            "metadata": {"name": "empty-string-data"},
            "stringData": {}
        });
        assert!(enforce_invariants(&doc).is_ok());
    }

    // ── invariant 0.1 — mutable tag ban ──────────────────────────────────────

    #[test]
    fn deployment_with_latest_tag_is_rejected() {
        let doc = json!({
            "kind": "Deployment",
            "metadata": {"name": "web"},
            "spec": {
                "template": {
                    "spec": {
                        "containers": [{"name": "app", "image": "nginx:latest"}]
                    }
                }
            }
        });
        let err = enforce_invariants(&doc).err().unwrap();
        assert!(
            err.contains("invariant_0_1"),
            "expected 0_1 violation, got: {err}"
        );
    }

    #[test]
    fn deployment_with_semver_tag_is_admitted() {
        let doc = json!({
            "kind": "Deployment",
            "metadata": {"name": "web"},
            "spec": {
                "template": {
                    "spec": {
                        "containers": [{"name": "app", "image": "nginx:1.25.3"}]
                    }
                }
            }
        });
        assert!(enforce_invariants(&doc).is_ok());
    }

    #[test]
    fn deployment_with_digest_pin_is_admitted() {
        let doc = json!({
            "kind": "Deployment",
            "metadata": {"name": "web"},
            "spec": {
                "template": {
                    "spec": {
                        "containers": [{"name": "app", "image": "nginx@sha256:abc123def456"}]
                    }
                }
            }
        });
        assert!(enforce_invariants(&doc).is_ok());
    }

    // ── invariant 0.2 — resources injection ──────────────────────────────────

    #[test]
    fn missing_resources_block_is_auto_injected() {
        let doc = json!({
            "kind": "Deployment",
            "metadata": {"name": "api"},
            "spec": {
                "template": {
                    "spec": {
                        "containers": [{"name": "app", "image": "myapp:1.0.0"}]
                    }
                }
            }
        });
        let result = enforce_invariants(&doc).unwrap();
        let res_ptr = "/spec/template/spec/containers/0/resources/requests/cpu";
        assert!(
            result.mutated_doc.pointer(res_ptr).is_some(),
            "resources.requests.cpu should be injected"
        );
        assert!(result
            .applied_fixes
            .iter()
            .any(|f| f.contains("invariant 0.2")));
    }

    #[test]
    fn partial_resources_block_gets_limits_backfilled() {
        let doc = json!({
            "kind": "Deployment",
            "metadata": {"name": "api"},
            "spec": {
                "template": {
                    "spec": {
                        "containers": [{
                            "name": "app",
                            "image": "myapp:1.0.0",
                            "resources": {
                                "requests": {"cpu": "200m", "memory": "256Mi"}
                            }
                        }]
                    }
                }
            }
        });
        let result = enforce_invariants(&doc).unwrap();
        assert!(
            result
                .mutated_doc
                .pointer("/spec/template/spec/containers/0/resources/limits")
                .is_some(),
            "limits should be backfilled"
        );
    }

    // ── invariant 0.3 — securityContext ──────────────────────────────────────

    #[test]
    fn missing_security_context_is_auto_injected() {
        let doc = json!({
            "kind": "Deployment",
            "metadata": {"name": "api"},
            "spec": {
                "template": {
                    "spec": {
                        "containers": [{"name": "app", "image": "myapp:1.0.0"}]
                    }
                }
            }
        });
        let result = enforce_invariants(&doc).unwrap();
        let sec_ptr = "/spec/template/spec/containers/0/securityContext/runAsNonRoot";
        assert_eq!(result.mutated_doc.pointer(sec_ptr), Some(&json!(true)));
    }

    #[test]
    fn privilege_escalation_override_is_corrected() {
        let doc = json!({
            "kind": "Deployment",
            "metadata": {"name": "bad-app"},
            "spec": {
                "template": {
                    "spec": {
                        "containers": [{
                            "name": "app",
                            "image": "myapp:1.0.0",
                            "securityContext": {
                                "allowPrivilegeEscalation": true,
                                "readOnlyRootFilesystem": false,
                                "runAsNonRoot": false
                            }
                        }]
                    }
                }
            }
        });
        let result = enforce_invariants(&doc).unwrap();
        let esc_ptr = "/spec/template/spec/containers/0/securityContext/allowPrivilegeEscalation";
        assert_eq!(result.mutated_doc.pointer(esc_ptr), Some(&json!(false)));
    }

    // ── §1.4 — probe injection ────────────────────────────────────────────────

    #[test]
    fn probes_are_injected_when_container_port_is_declared() {
        let doc = json!({
            "kind": "Deployment",
            "metadata": {"name": "api"},
            "spec": {
                "template": {
                    "spec": {
                        "containers": [{
                            "name": "app",
                            "image": "myapp:1.0.0",
                            "ports": [{"containerPort": 8080}]
                        }]
                    }
                }
            }
        });
        let result = enforce_invariants(&doc).unwrap();
        let liveness_ptr = "/spec/template/spec/containers/0/livenessProbe/tcpSocket/port";
        assert_eq!(result.mutated_doc.pointer(liveness_ptr), Some(&json!(8080)));
        let readiness_ptr = "/spec/template/spec/containers/0/readinessProbe/tcpSocket/port";
        assert_eq!(
            result.mutated_doc.pointer(readiness_ptr),
            Some(&json!(8080))
        );
    }

    #[test]
    fn probes_not_injected_when_no_ports_declared() {
        let doc = json!({
            "kind": "Deployment",
            "metadata": {"name": "worker"},
            "spec": {
                "template": {
                    "spec": {
                        "containers": [{"name": "worker", "image": "myworker:1.0.0"}]
                    }
                }
            }
        });
        let result = enforce_invariants(&doc).unwrap();
        assert!(
            result
                .mutated_doc
                .pointer("/spec/template/spec/containers/0/livenessProbe")
                .is_none(),
            "liveness probe should NOT be injected without declared ports"
        );
    }

    // ── §0.4 — Namespace default-deny NetworkPolicy companion ────────────────

    #[test]
    fn namespace_creation_emits_default_deny_network_policy_companion() {
        let doc = json!({
            "kind": "Namespace",
            "metadata": {"name": "my-ns"}
        });
        let (adm, companions) = enforce_invariants_with_companions(&doc).unwrap();
        assert_eq!(companions.len(), 1);
        assert_eq!(companions[0].kind, "NetworkPolicy");
        assert_eq!(companions[0].namespace.as_deref(), Some("my-ns"));
        assert!(companions[0].yaml.contains("indrajala-default-deny"));
        assert!(adm.applied_fixes.iter().any(|f| f.contains("0.4")));
    }

    #[test]
    fn non_namespace_resource_produces_no_companions() {
        let doc = json!({
            "kind": "Deployment",
            "metadata": {"name": "api"},
            "spec": {
                "template": {
                    "spec": {
                        "containers": [{"name": "app", "image": "myapp:2.0.0"}]
                    }
                }
            }
        });
        let (_, companions) = enforce_invariants_with_companions(&doc).unwrap();
        assert!(companions.is_empty());
    }

    // ── Pod (bare, not workload) ──────────────────────────────────────────────

    #[test]
    fn bare_pod_mutable_tag_is_rejected() {
        let doc = json!({
            "kind": "Pod",
            "metadata": {"name": "debug-pod"},
            "spec": {
                "containers": [{"name": "debug", "image": "busybox:latest"}]
            }
        });
        let err = enforce_invariants(&doc).err().unwrap();
        assert!(err.contains("invariant_0_1"));
    }

    #[test]
    fn bare_pod_with_valid_image_is_admitted_and_enriched() {
        let doc = json!({
            "kind": "Pod",
            "metadata": {"name": "debug-pod"},
            "spec": {
                "containers": [{"name": "debug", "image": "busybox:1.36.1"}]
            }
        });
        let result = enforce_invariants(&doc).unwrap();
        assert_eq!(result.blast_radius, 30);
        // pod-level securityContext should be added
        assert!(result
            .mutated_doc
            .pointer("/spec/securityContext")
            .is_some());
    }

    // ── Multiple containers ───────────────────────────────────────────────────

    #[test]
    fn all_containers_in_deployment_are_validated() {
        let doc = json!({
            "kind": "Deployment",
            "metadata": {"name": "multi"},
            "spec": {
                "template": {
                    "spec": {
                        "containers": [
                            {"name": "a", "image": "myapp:1.0.0"},
                            {"name": "b", "image": "sidecar:latest"}
                        ]
                    }
                }
            }
        });
        // Second container has mutable tag — must be rejected
        let err = enforce_invariants(&doc).err().unwrap();
        assert!(err.contains("invariant_0_1"));
    }

    // ── enforce_invariants convenience wrapper ────────────────────────────────

    #[test]
    fn enforce_invariants_wrapper_propagates_ok_and_err() {
        let good = json!({
            "kind": "ConfigMap",
            "metadata": {"name": "cfg"}
        });
        assert!(enforce_invariants(&good).is_ok());

        let bad = json!({
            "kind": "Deployment",
            "metadata": {"name": "x"},
            "spec": {"template": {"spec": {"containers": [{"name": "c", "image": "img:dev"}]}}}
        });
        assert!(enforce_invariants(&bad).is_err());
    }
}
