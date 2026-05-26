use std::path::PathBuf;
use std::time::Instant;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tokio::process::Command;
use tracing::{info, warn};

use crate::cluster::SandboxCluster;
use crate::error::SandboxError;

/// A single step result inside a pipeline stage.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StepResult {
    pub name: String,
    pub ok: bool,
    pub output: String,
    pub duration_ms: u64,
}

/// Result from the validate stage.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidateResult {
    pub passed: bool,
    pub steps: Vec<StepResult>,
    pub sandbox_cluster: String,
    pub started_at: String,
    pub duration_ms: u64,
}

/// Result from the promote stage.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PromoteResult {
    pub promoted: bool,
    pub steps: Vec<StepResult>,
    pub target_platform: String,
    pub started_at: String,
    pub duration_ms: u64,
}

/// Full pipeline result: validate then optionally promote.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PipelineResult {
    pub validate: ValidateResult,
    pub promote: Option<PromoteResult>,
}

/// Request to run the sandbox pipeline.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PipelineRequest {
    /// Raw YAML manifest(s) to validate and promote.
    pub manifest_yaml: String,
    /// Namespace to apply into (sandbox and target).
    pub namespace: String,
    /// When true, promote to the target cluster on validate success.
    pub auto_promote: bool,
    /// Kubeconfig for the target cluster (base64-encoded). Required if auto_promote=true.
    pub target_kubeconfig_b64: Option<String>,
    /// Label for the target platform in logs/results.
    pub target_platform: Option<String>,
    /// Absolute path to the kind-cluster.yaml template.
    pub cluster_template: PathBuf,
}

/// Run the full validate→promote pipeline against an ephemeral kind cluster.
pub async fn run_pipeline(req: PipelineRequest) -> Result<PipelineResult, SandboxError> {
    let pipeline_start = Instant::now();
    info!(namespace = %req.namespace, auto_promote = req.auto_promote, "starting sandbox pipeline");

    let cluster = SandboxCluster::create(&req.cluster_template).await?;
    let cluster_name = cluster.name.clone();

    let validate = match run_validate(&cluster, &req).await {
        Ok(v) => {
            info!(passed = v.passed, "validate stage complete");
            v
        }
        Err(e) => {
            warn!(error = %e, "validate stage error — deleting cluster");
            let _ = cluster.delete().await;
            return Err(e);
        }
    };

    let promote = if validate.passed && req.auto_promote {
        match run_promote(&req).await {
            Ok(p) => {
                info!(promoted = p.promoted, "promote stage complete");
                Some(p)
            }
            Err(e) => {
                warn!(error = %e, "promote stage error");
                let _ = cluster.delete().await;
                return Err(e);
            }
        }
    } else {
        None
    };

    info!(
        cluster = %cluster_name,
        total_ms = pipeline_start.elapsed().as_millis(),
        "pipeline done — deleting sandbox cluster"
    );
    cluster.delete().await?;

    Ok(PipelineResult { validate, promote })
}

async fn run_validate(
    cluster: &SandboxCluster,
    req: &PipelineRequest,
) -> Result<ValidateResult, SandboxError> {
    let started_at = Utc::now().to_rfc3339();
    let start = Instant::now();
    let mut steps = Vec::new();

    // Step 1 — write manifest to a temp file.
    let manifest_file = std::env::temp_dir().join(format!("{}-manifest.yaml", cluster.name));
    tokio::fs::write(&manifest_file, req.manifest_yaml.as_bytes())
        .await
        .map_err(|e| SandboxError::Io(e.to_string()))?;

    // Step 2 — ensure target namespace exists in sandbox.
    let ns_step = {
        let start = Instant::now();
        match cluster
            .kubectl(&["create", "namespace", &req.namespace, "--dry-run=client"])
            .await
        {
            Ok((out, ok)) => StepResult {
                name: "create-namespace".into(),
                ok,
                output: out.chars().take(4096).collect(),
                duration_ms: start.elapsed().as_millis() as u64,
            },
            Err(e) => StepResult {
                name: "create-namespace".into(),
                ok: false,
                output: e.to_string(),
                duration_ms: start.elapsed().as_millis() as u64,
            },
        }
    };
    steps.push(ns_step);

    // Step 3 — dry-run apply (schema validation).
    let mf_str = manifest_file.to_str().unwrap_or("").to_string();
    let dry_run_step = {
        let start = Instant::now();
        match cluster
            .kubectl(&[
                "apply",
                "--dry-run=server",
                "-f",
                &mf_str,
                "-n",
                &req.namespace,
            ])
            .await
        {
            Ok((out, ok)) => StepResult {
                name: "dry-run-apply".into(),
                ok,
                output: out.chars().take(4096).collect(),
                duration_ms: start.elapsed().as_millis() as u64,
            },
            Err(e) => StepResult {
                name: "dry-run-apply".into(),
                ok: false,
                output: e.to_string(),
                duration_ms: start.elapsed().as_millis() as u64,
            },
        }
    };
    let dry_run_ok = dry_run_step.ok;
    steps.push(dry_run_step);

    // Step 4 — live apply in sandbox (only if dry-run passed).
    if dry_run_ok {
        let start = Instant::now();
        let apply_step = match cluster
            .kubectl(&["apply", "-f", &mf_str, "-n", &req.namespace])
            .await
        {
            Ok((out, ok)) => StepResult {
                name: "sandbox-apply".into(),
                ok,
                output: out.chars().take(4096).collect(),
                duration_ms: start.elapsed().as_millis() as u64,
            },
            Err(e) => StepResult {
                name: "sandbox-apply".into(),
                ok: false,
                output: e.to_string(),
                duration_ms: start.elapsed().as_millis() as u64,
            },
        };
        steps.push(apply_step);
    }

    // Step 5 — native manifest security scan (best-effort, advisory: never
    // fails the pipeline). Scanning is a capability INDRAJĀLA provides in-
    // process — no external scanner binary, works air-gapped. See manifest_scan.
    let scan_started = Instant::now();
    let scan_report = crate::manifest_scan::scan_manifests(&req.manifest_yaml);
    if !scan_report.clean() {
        warn!(
            critical = scan_report.critical,
            high = scan_report.high,
            "manifest scan found HIGH/CRITICAL misconfigurations"
        );
    }
    steps.push(StepResult {
        name: "manifest-scan".into(),
        ok: scan_report.clean(),
        output: scan_report.summary().chars().take(4096).collect(),
        duration_ms: scan_started.elapsed().as_millis() as u64,
    });

    // Clean up temp file.
    let _ = tokio::fs::remove_file(&manifest_file).await;

    let passed = steps
        .iter()
        .filter(|s| ["dry-run-apply", "sandbox-apply"].contains(&s.name.as_str()))
        .all(|s| s.ok);
    Ok(ValidateResult {
        passed,
        steps,
        sandbox_cluster: cluster.name.clone(),
        started_at,
        duration_ms: start.elapsed().as_millis() as u64,
    })
}

async fn run_promote(req: &PipelineRequest) -> Result<PromoteResult, SandboxError> {
    let target_kubeconfig_b64 = req
        .target_kubeconfig_b64
        .as_deref()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            SandboxError::Promote("auto_promote=true but target_kubeconfig_b64 is missing".into())
        })?;

    let started_at = Utc::now().to_rfc3339();
    let start = Instant::now();
    let mut steps = Vec::new();

    // Decode and write target kubeconfig to a temp file.
    let decoded = base64_decode(target_kubeconfig_b64)
        .map_err(|e| SandboxError::Promote(format!("bad target_kubeconfig_b64: {e}")))?;
    let target_kc = std::env::temp_dir().join(format!("promote-{}.kubeconfig", uuid_short()));
    tokio::fs::write(&target_kc, &decoded)
        .await
        .map_err(|e| SandboxError::Io(e.to_string()))?;

    let manifest_file =
        std::env::temp_dir().join(format!("promote-{}-manifest.yaml", uuid_short()));
    tokio::fs::write(&manifest_file, req.manifest_yaml.as_bytes())
        .await
        .map_err(|e| SandboxError::Io(e.to_string()))?;

    // Apply to target cluster.
    let apply_step = {
        let start = Instant::now();
        let kc = target_kc.to_str().unwrap_or("").to_string();
        let mf = manifest_file.to_str().unwrap_or("").to_string();
        let ns = req.namespace.clone();
        match Command::new("kubectl")
            .args(["--kubeconfig", &kc, "apply", "-f", &mf, "-n", &ns])
            .output()
            .await
        {
            Ok(out) => {
                let text = String::from_utf8_lossy(&out.stdout).to_string()
                    + &String::from_utf8_lossy(&out.stderr);
                StepResult {
                    name: "target-apply".into(),
                    ok: out.status.success(),
                    output: text.chars().take(4096).collect(),
                    duration_ms: start.elapsed().as_millis() as u64,
                }
            }
            Err(e) => StepResult {
                name: "target-apply".into(),
                ok: false,
                output: e.to_string(),
                duration_ms: start.elapsed().as_millis() as u64,
            },
        }
    };
    let promoted = apply_step.ok;
    steps.push(apply_step);

    // Cleanup temp files.
    let _ = tokio::fs::remove_file(&target_kc).await;
    let _ = tokio::fs::remove_file(&manifest_file).await;

    Ok(PromoteResult {
        promoted,
        steps,
        target_platform: req
            .target_platform
            .clone()
            .unwrap_or_else(|| "target".into()),
        started_at,
        duration_ms: start.elapsed().as_millis() as u64,
    })
}

/// Run an external command as a pipeline step. Retained for tests only — the
/// validate stage no longer shells out (the manifest scan is native).
#[cfg(test)]
async fn run_step_cmd(name: &str, program: &str, args: &[&str]) -> StepResult {
    let start = Instant::now();
    let out = Command::new(program).args(args).output().await;
    let duration_ms = start.elapsed().as_millis() as u64;
    match out {
        Ok(o) => {
            let text = String::from_utf8_lossy(&o.stdout).to_string()
                + &String::from_utf8_lossy(&o.stderr);
            StepResult {
                name: name.to_string(),
                ok: o.status.success(),
                output: text.chars().take(4096).collect(),
                duration_ms,
            }
        }
        Err(e) => StepResult {
            name: name.to_string(),
            ok: false,
            output: format!("{program} not found or failed to run: {e}"),
            duration_ms,
        },
    }
}

fn uuid_short() -> String {
    uuid::Uuid::new_v4().to_string()[..8].to_string()
}

fn base64_decode(s: &str) -> Result<Vec<u8>, String> {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len() * 3 / 4);
    let table: [u8; 128] = {
        let mut t = [255u8; 128];
        for (i, &c) in b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
            .iter()
            .enumerate()
        {
            t[c as usize] = i as u8;
        }
        t
    };
    let clean: Vec<u8> = bytes
        .iter()
        .copied()
        .filter(|&b| b != b'\n' && b != b'\r')
        .collect();
    for chunk in clean.chunks(4) {
        if chunk.len() < 2 {
            break;
        }
        let a = *table.get(chunk[0] as usize).unwrap_or(&255);
        let b = *table.get(chunk[1] as usize).unwrap_or(&255);
        let c = if chunk.len() > 2 && chunk[2] != b'=' {
            *table.get(chunk[2] as usize).unwrap_or(&255)
        } else {
            0
        };
        let d = if chunk.len() > 3 && chunk[3] != b'=' {
            *table.get(chunk[3] as usize).unwrap_or(&255)
        } else {
            0
        };
        if a == 255 || b == 255 {
            return Err("invalid base64 byte".to_string());
        }
        out.push((a << 2) | (b >> 4));
        if chunk.len() > 2 && chunk[2] != b'=' {
            out.push((b << 4) | (c >> 2));
        }
        if chunk.len() > 3 && chunk[3] != b'=' {
            out.push((c << 6) | d);
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::{base64_decode, run_step_cmd, uuid_short, StepResult};

    #[test]
    fn base64_decode_accepts_padding_and_line_breaks() {
        assert_eq!(base64_decode("").unwrap(), b"");
        assert_eq!(base64_decode("Zg==").unwrap(), b"f");
        assert_eq!(base64_decode("Zm8=").unwrap(), b"fo");
        assert_eq!(base64_decode("Zm9v\n").unwrap(), b"foo");
        assert!(base64_decode("!!").unwrap_err().contains("invalid base64"));
    }

    #[test]
    fn uuid_short_is_eight_ascii_hex_chars() {
        let value = uuid_short();
        assert_eq!(value.len(), 8);
        assert!(value.bytes().all(|byte| byte.is_ascii_hexdigit()));
    }

    #[test]
    fn step_result_json_roundtrip_preserves_audit_fields() {
        let step = StepResult {
            name: "dry-run-apply".to_string(),
            ok: true,
            output: "configmap/demo configured".to_string(),
            duration_ms: 42,
        };
        let encoded = serde_json::to_string(&step).unwrap();
        let decoded: StepResult = serde_json::from_str(&encoded).unwrap();
        assert_eq!(decoded.name, step.name);
        assert!(decoded.ok);
        assert_eq!(decoded.duration_ms, 42);
    }

    #[test]
    fn validate_result_serde_round_trip() {
        use super::ValidateResult;
        let vr = ValidateResult {
            passed: true,
            steps: vec![StepResult {
                name: "apply".to_string(),
                ok: true,
                output: "ok".to_string(),
                duration_ms: 10,
            }],
            sandbox_cluster: "kind-indrajala-sandbox".to_string(),
            started_at: "2026-05-20T00:00:00Z".to_string(),
            duration_ms: 200,
        };
        let json = serde_json::to_string(&vr).unwrap();
        let decoded: ValidateResult = serde_json::from_str(&json).unwrap();
        assert!(decoded.passed);
        assert_eq!(decoded.steps.len(), 1);
        assert_eq!(decoded.sandbox_cluster, "kind-indrajala-sandbox");
    }

    #[test]
    fn promote_result_serde_round_trip() {
        use super::PromoteResult;
        let pr = PromoteResult {
            promoted: false,
            steps: vec![],
            target_platform: "prod-cluster".to_string(),
            started_at: "2026-05-20T01:00:00Z".to_string(),
            duration_ms: 50,
        };
        let json = serde_json::to_string(&pr).unwrap();
        let decoded: PromoteResult = serde_json::from_str(&json).unwrap();
        assert!(!decoded.promoted);
        assert_eq!(decoded.target_platform, "prod-cluster");
    }

    #[test]
    fn pipeline_result_serde_round_trip_with_no_promote() {
        use super::{PipelineResult, ValidateResult};
        let result = PipelineResult {
            validate: ValidateResult {
                passed: true,
                steps: vec![],
                sandbox_cluster: "kind-test".to_string(),
                started_at: "2026-05-20T00:00:00Z".to_string(),
                duration_ms: 100,
            },
            promote: None,
        };
        let json = serde_json::to_string(&result).unwrap();
        let decoded: PipelineResult = serde_json::from_str(&json).unwrap();
        assert!(decoded.validate.passed);
        assert!(decoded.promote.is_none());
    }

    #[test]
    fn pipeline_request_serde_round_trip() {
        use super::PipelineRequest;
        let req = PipelineRequest {
            manifest_yaml: "apiVersion: v1\nkind: ConfigMap".to_string(),
            namespace: "production".to_string(),
            auto_promote: false,
            target_kubeconfig_b64: None,
            target_platform: Some("prod".to_string()),
            cluster_template: std::path::PathBuf::from("templates/kind.yaml"),
        };
        let json = serde_json::to_string(&req).unwrap();
        let decoded: PipelineRequest = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.namespace, "production");
        assert!(!decoded.auto_promote);
        assert!(decoded.target_kubeconfig_b64.is_none());
        assert_eq!(decoded.target_platform.as_deref(), Some("prod"));
    }

    #[test]
    fn base64_decode_known_vectors() {
        // RFC 4648 standard test vectors
        assert_eq!(base64_decode("Zg==").unwrap(), b"f");
        assert_eq!(base64_decode("Zm8=").unwrap(), b"fo");
        assert_eq!(base64_decode("Zm9v").unwrap(), b"foo");
        assert_eq!(base64_decode("aGVsbG8gd29ybGQ=").unwrap(), b"hello world");
    }

    #[test]
    fn base64_decode_incomplete_chunk_is_ignored() {
        // Single-char input is < 2 bytes per chunk → treated as empty
        let result = base64_decode("A");
        assert!(result.is_ok());
        assert!(result.unwrap().is_empty());
    }

    #[tokio::test]
    async fn run_step_cmd_reports_missing_program_without_panicking() {
        let step = run_step_cmd(
            "missing-tool",
            "definitely-not-installed-indrajala-sandbox-test",
            &[],
        )
        .await;
        assert_eq!(step.name, "missing-tool");
        assert!(!step.ok);
        assert!(step.output.contains("not found or failed to run"));
    }
}
