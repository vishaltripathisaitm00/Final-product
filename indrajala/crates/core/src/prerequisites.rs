use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::env;
use std::path::{Path, PathBuf};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PrerequisiteKind {
    Binary,
    Archive,
    Model,
    Ruleset,
    CertificateBundle,
    ScannerDatabase,
    TemplatePack,
    SystemPackage,
    PythonPackage,
    RustCrate,
    NodePackage,
    VendorSdk,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum PrerequisiteInstallMode {
    #[default]
    Auto,
    Online,
    Offline,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrerequisiteSpec {
    pub name: String,
    pub version: String,
    pub kind: PrerequisiteKind,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub sha256: Option<String>,
    #[serde(default)]
    pub executable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimePrerequisiteSpec {
    pub id: String,
    pub display_name: String,
    pub description: String,
    pub kind: PrerequisiteKind,
    pub binary_names: Vec<String>,
    pub apt_packages: Vec<String>,
    pub dnf_packages: Vec<String>,
    pub pacman_packages: Vec<String>,
    pub brew_packages: Vec<String>,
    pub pip_packages: Vec<String>,
    pub cargo_packages: Vec<String>,
    pub npm_packages: Vec<String>,
    pub offline_artifacts: Vec<String>,
    pub optional: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrerequisiteRecord {
    pub spec: PrerequisiteSpec,
    pub local_path: PathBuf,
    pub installed_at: DateTime<Utc>,
    pub verified_sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PrerequisiteManifest {
    pub records: BTreeMap<String, PrerequisiteRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RuntimePrerequisiteStatus {
    pub id: String,
    pub display_name: String,
    pub ready: bool,
    pub detected_paths: BTreeMap<String, PathBuf>,
    pub missing_binaries: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PrerequisiteInstallStep {
    pub label: String,
    pub command: String,
    pub args: Vec<String>,
    pub source: String,
    pub mutates_system: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrerequisiteInstallReport {
    pub id: String,
    pub display_name: String,
    pub mode: PrerequisiteInstallMode,
    pub dry_run: bool,
    pub before: RuntimePrerequisiteStatus,
    pub after: RuntimePrerequisiteStatus,
    pub steps: Vec<PrerequisiteInstallStep>,
    pub executed: Vec<CommandExecution>,
    pub bundle_dirs: Vec<PathBuf>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CommandExecution {
    pub command: String,
    pub args: Vec<String>,
    pub status: i32,
    pub stdout: String,
    pub stderr: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrerequisiteInstallOptions {
    #[serde(default)]
    pub ids: Vec<String>,
    #[serde(default)]
    pub mode: PrerequisiteInstallMode,
    #[serde(default)]
    pub dry_run: bool,
    #[serde(default = "default_true")]
    pub allow_sudo: bool,
    #[serde(default)]
    pub bundle_dirs: Vec<PathBuf>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AirgapBundlePlan {
    pub generated_at: DateTime<Utc>,
    pub bundle_dirs: Vec<PathBuf>,
    pub prerequisites: Vec<RuntimePrerequisiteSpec>,
    pub artifact_names: BTreeMap<String, Vec<String>>,
}

#[derive(Debug, Clone)]
pub struct PrerequisiteManager {
    root_dir: PathBuf,
    manifest_path: PathBuf,
    client: reqwest::Client,
}

impl Default for PrerequisiteInstallOptions {
    fn default() -> Self {
        Self {
            ids: Vec::new(),
            mode: PrerequisiteInstallMode::Auto,
            dry_run: false,
            allow_sudo: true,
            bundle_dirs: Vec::new(),
        }
    }
}

impl PrerequisiteManager {
    pub fn new(root_dir: impl Into<PathBuf>) -> Self {
        let root_dir = root_dir.into();
        let manifest_path = root_dir.join("prerequisites.manifest.json");
        Self {
            root_dir,
            manifest_path,
            client: reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(120))
                .build()
                .unwrap_or_default(),
        }
    }

    pub fn root_dir(&self) -> &Path {
        &self.root_dir
    }

    pub async fn ensure(&self, spec: &PrerequisiteSpec) -> Result<PrerequisiteRecord> {
        tokio::fs::create_dir_all(&self.root_dir).await?;
        let target = self.target_path(spec);

        if target.exists() {
            let digest = sha256_file(&target).await?;
            verify_digest(spec, &digest)?;
            let record = PrerequisiteRecord {
                spec: spec.clone(),
                local_path: target,
                installed_at: Utc::now(),
                verified_sha256: digest,
            };
            self.upsert_manifest(record.clone()).await?;
            return Ok(record);
        }

        if spec.url.trim().is_empty() {
            anyhow::bail!(
                "{} has no download URL and no local bundle match",
                spec.name
            );
        }

        let tmp = target.with_extension("download");
        if let Some(parent) = target.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }

        let response = self
            .client
            .get(&spec.url)
            .send()
            .await
            .with_context(|| format!("failed to download {}", spec.url))?;
        if !response.status().is_success() {
            anyhow::bail!(
                "download failed for {}: HTTP {}",
                spec.url,
                response.status()
            );
        }
        let bytes = response.bytes().await?;
        let digest = hex::encode(Sha256::digest(&bytes));
        verify_digest(spec, &digest)?;

        let mut file = tokio::fs::File::create(&tmp).await?;
        file.write_all(&bytes).await?;
        file.flush().await?;
        drop(file);
        tokio::fs::rename(&tmp, &target).await?;

        #[cfg(unix)]
        if spec.executable {
            use std::os::unix::fs::PermissionsExt;
            let mut permissions = tokio::fs::metadata(&target).await?.permissions();
            permissions.set_mode(0o750);
            tokio::fs::set_permissions(&target, permissions).await?;
        }

        let record = PrerequisiteRecord {
            spec: spec.clone(),
            local_path: target,
            installed_at: Utc::now(),
            verified_sha256: digest,
        };
        self.upsert_manifest(record.clone()).await?;
        Ok(record)
    }

    pub async fn ensure_all(&self, specs: &[PrerequisiteSpec]) -> Result<Vec<PrerequisiteRecord>> {
        let mut records = Vec::with_capacity(specs.len());
        for spec in specs {
            records.push(self.ensure(spec).await?);
        }
        Ok(records)
    }

    pub fn runtime_status(&self, spec: &RuntimePrerequisiteSpec) -> RuntimePrerequisiteStatus {
        let detected_paths = spec
            .binary_names
            .iter()
            .filter_map(|binary| {
                self.find_managed_or_system_executable(binary)
                    .map(|path| (binary.clone(), path))
            })
            .collect::<BTreeMap<_, _>>();
        let missing_binaries = spec
            .binary_names
            .iter()
            .filter(|binary| !detected_paths.contains_key(*binary))
            .cloned()
            .collect::<Vec<_>>();
        let ready = spec.binary_names.is_empty()
            || !detected_paths.is_empty()
            || self.special_runtime_ready(spec, &detected_paths);
        RuntimePrerequisiteStatus {
            id: spec.id.clone(),
            display_name: spec.display_name.clone(),
            ready,
            detected_paths,
            missing_binaries,
        }
    }

    pub fn runtime_catalog_status(&self) -> Vec<RuntimePrerequisiteStatus> {
        default_runtime_prerequisites()
            .iter()
            .map(|spec| self.runtime_status(spec))
            .collect()
    }

    pub async fn ensure_runtime_prerequisites(
        &self,
        options: &PrerequisiteInstallOptions,
    ) -> Result<Vec<PrerequisiteInstallReport>> {
        let catalog = default_runtime_prerequisites();
        let ids = options.ids.iter().cloned().collect::<BTreeSet<_>>();
        let selected = catalog
            .iter()
            .filter(|spec| ids.is_empty() || ids.contains(&spec.id))
            .collect::<Vec<_>>();

        if !ids.is_empty() {
            let known = catalog
                .iter()
                .map(|spec| spec.id.clone())
                .collect::<BTreeSet<_>>();
            let unknown = ids.difference(&known).cloned().collect::<Vec<_>>();
            if !unknown.is_empty() {
                anyhow::bail!("unknown prerequisites: {}", unknown.join(", "));
            }
        }

        let mut reports = Vec::with_capacity(selected.len());
        for spec in selected {
            reports.push(self.ensure_runtime_prerequisite(spec, options).await?);
        }
        Ok(reports)
    }

    pub async fn ensure_runtime_prerequisite(
        &self,
        spec: &RuntimePrerequisiteSpec,
        options: &PrerequisiteInstallOptions,
    ) -> Result<PrerequisiteInstallReport> {
        tokio::fs::create_dir_all(self.root_dir.join("bin")).await?;
        tokio::fs::create_dir_all(self.root_dir.join("vendor")).await?;

        let before = self.runtime_status(spec);
        let bundle_dirs = self.bundle_dirs(&options.bundle_dirs);
        let steps = if before.ready {
            Vec::new()
        } else {
            self.install_steps(spec, options, &bundle_dirs)?
        };

        let mut executed = Vec::new();
        if !options.dry_run {
            for step in &steps {
                executed.push(execute_step(step, options.allow_sudo).await?);
            }
        }

        let after = self.runtime_status(spec);
        Ok(PrerequisiteInstallReport {
            id: spec.id.clone(),
            display_name: spec.display_name.clone(),
            mode: options.mode,
            dry_run: options.dry_run,
            before,
            after,
            steps,
            executed,
            bundle_dirs,
        })
    }

    pub fn airgap_bundle_plan(&self, ids: &[String]) -> AirgapBundlePlan {
        let wanted = ids.iter().cloned().collect::<BTreeSet<_>>();
        let prerequisites = default_runtime_prerequisites()
            .into_iter()
            .filter(|spec| wanted.is_empty() || wanted.contains(&spec.id))
            .collect::<Vec<_>>();
        let artifact_names = prerequisites
            .iter()
            .map(|spec| (spec.id.clone(), spec.offline_artifacts.clone()))
            .collect::<BTreeMap<_, _>>();
        AirgapBundlePlan {
            generated_at: Utc::now(),
            bundle_dirs: self.bundle_dirs(&[]),
            prerequisites,
            artifact_names,
        }
    }

    pub async fn manifest(&self) -> Result<PrerequisiteManifest> {
        if !self.manifest_path.exists() {
            return Ok(PrerequisiteManifest::default());
        }
        let raw = tokio::fs::read_to_string(&self.manifest_path).await?;
        Ok(serde_json::from_str(&raw).unwrap_or_default())
    }

    async fn upsert_manifest(&self, record: PrerequisiteRecord) -> Result<()> {
        let mut manifest = self.manifest().await?;
        manifest.records.insert(
            manifest_key(&record.spec.name, &record.spec.version),
            record,
        );
        let raw = serde_json::to_string_pretty(&manifest)?;
        tokio::fs::write(&self.manifest_path, raw).await?;
        Ok(())
    }

    fn target_path(&self, spec: &PrerequisiteSpec) -> PathBuf {
        let safe_name = sanitize_segment(&spec.name);
        let safe_version = sanitize_segment(&spec.version);
        self.root_dir
            .join(format!("{}-{}", safe_name, safe_version))
    }

    fn find_managed_or_system_executable(&self, command: &str) -> Option<PathBuf> {
        [
            self.root_dir.join("bin").join(command),
            home_dir().join(".local").join("bin").join(command),
            home_dir().join(".cargo").join("bin").join(command),
        ]
        .into_iter()
        .find(|path| path.is_file())
        .or_else(|| find_executable(command))
    }

    fn special_runtime_ready(
        &self,
        spec: &RuntimePrerequisiteSpec,
        detected_paths: &BTreeMap<String, PathBuf>,
    ) -> bool {
        if spec.id == "openxr-runtime" {
            return env::var("XR_RUNTIME_JSON")
                .ok()
                .filter(|path| !path.is_empty() && Path::new(path).exists())
                .is_some()
                || Path::new("/usr/share/openxr/1/openxr_monado.json").exists()
                || Path::new("/usr/share/openxr/1/openxr_steamvr.json").exists();
        }
        !detected_paths.is_empty()
    }

    fn install_steps(
        &self,
        spec: &RuntimePrerequisiteSpec,
        options: &PrerequisiteInstallOptions,
        bundle_dirs: &[PathBuf],
    ) -> Result<Vec<PrerequisiteInstallStep>> {
        let mut steps = Vec::new();
        if options.mode != PrerequisiteInstallMode::Online {
            steps.extend(self.offline_steps(spec, bundle_dirs));
            if options.mode == PrerequisiteInstallMode::Offline {
                if steps.is_empty() {
                    anyhow::bail!(
                        "offline artifacts for {} not found in {}",
                        spec.id,
                        bundle_dirs
                            .iter()
                            .map(|path| path.display().to_string())
                            .collect::<Vec<_>>()
                            .join(", ")
                    );
                }
                return Ok(steps);
            }
        }

        if steps.is_empty() && options.mode != PrerequisiteInstallMode::Offline {
            steps.extend(online_steps(spec)?);
        }

        if steps.is_empty() {
            anyhow::bail!("no install strategy available for {}", spec.id);
        }
        Ok(steps)
    }

    fn offline_steps(
        &self,
        spec: &RuntimePrerequisiteSpec,
        bundle_dirs: &[PathBuf],
    ) -> Vec<PrerequisiteInstallStep> {
        let artifacts = find_offline_artifacts(spec, bundle_dirs);
        artifacts
            .into_iter()
            .filter_map(|artifact| self.step_for_artifact(spec, artifact))
            .collect()
    }

    fn step_for_artifact(
        &self,
        spec: &RuntimePrerequisiteSpec,
        artifact: PathBuf,
    ) -> Option<PrerequisiteInstallStep> {
        let file_name = artifact.file_name()?.to_string_lossy().to_ascii_lowercase();
        let path = artifact.to_string_lossy().to_string();
        let bin_dir = self.root_dir.join("bin");
        if file_name.ends_with(".deb") {
            return Some(step(
                "offline dpkg install",
                "dpkg",
                ["-i", path.as_str()],
                &path,
                true,
            ));
        }
        if file_name.ends_with(".rpm") {
            return Some(step(
                "offline rpm install",
                "rpm",
                ["-Uvh", path.as_str()],
                &path,
                true,
            ));
        }
        if file_name.contains(".pkg.tar") {
            return Some(step(
                "offline pacman install",
                "pacman",
                ["-U", "--noconfirm", path.as_str()],
                &path,
                true,
            ));
        }
        if file_name.ends_with(".whl") {
            let parent = artifact.parent()?.to_string_lossy().to_string();
            return Some(step(
                "offline python wheel install",
                "python3",
                [
                    "-m",
                    "pip",
                    "install",
                    "--no-index",
                    "--find-links",
                    parent.as_str(),
                    path.as_str(),
                ],
                &path,
                false,
            ));
        }
        if file_name.ends_with(".tar.gz") || file_name.ends_with(".tgz") {
            let target = self.root_dir.join("vendor").to_string_lossy().to_string();
            return Some(step(
                "offline archive extract",
                "tar",
                ["-xzf", path.as_str(), "-C", target.as_str()],
                &path,
                false,
            ));
        }
        if file_name.ends_with(".zip") {
            let target = self.root_dir.join("vendor").to_string_lossy().to_string();
            return Some(step(
                "offline zip extract",
                "unzip",
                ["-o", path.as_str(), "-d", target.as_str()],
                &path,
                false,
            ));
        }
        if let Some(binary) = spec.binary_names.first() {
            let target = bin_dir.join(binary).to_string_lossy().to_string();
            return Some(step(
                "offline binary install",
                "install",
                ["-m", "0755", path.as_str(), target.as_str()],
                &path,
                false,
            ));
        }
        None
    }

    fn bundle_dirs(&self, extra: &[PathBuf]) -> Vec<PathBuf> {
        let mut dirs = Vec::new();
        if let Ok(value) = env::var("INDRAJALA_PREREQ_BUNDLE_DIR") {
            dirs.extend(env::split_paths(&value));
        }
        dirs.extend(extra.iter().cloned());
        dirs.push(self.root_dir.join("offline"));
        dirs.push(self.root_dir.join("bundles"));
        dirs.push(PathBuf::from("./deploy/airgap/prerequisites"));
        dirs.push(PathBuf::from("/opt/indrajala-airgap/prerequisites"));
        dedupe_existing_or_declared_dirs(dirs)
    }
}

pub fn default_managed_prerequisites() -> Vec<PrerequisiteSpec> {
    vec![PrerequisiteSpec {
        name: "prediction-rules".to_string(),
        version: "builtin".to_string(),
        kind: PrerequisiteKind::Ruleset,
        url: "https://example.invalid/indrajala/prediction-rules.toml".to_string(),
        sha256: None,
        executable: false,
    }]
}

pub fn default_runtime_prerequisites() -> Vec<RuntimePrerequisiteSpec> {
    vec![
        runtime(
            "tpm2-tools",
            "TPM 2.0 tools",
            "TPM attestation and ownership utilities",
            PrerequisiteKind::SystemPackage,
            ["tpm2_getcap"],
            ["tpm2-tools"],
            ["tpm2-tools"],
            ["tpm2-tools"],
            ["tpm2-tools"],
            [],
            [],
            [],
            [
                "tpm2-tools*.deb",
                "tpm2-tools*.rpm",
                "tpm2-tools*.pkg.tar*",
                "tpm2-tools*",
            ],
            false,
        ),
        runtime(
            "yubikey-manager",
            "YubiKey manager",
            "YubiKey discovery and HSM/PIV management",
            PrerequisiteKind::SystemPackage,
            ["ykman"],
            ["yubikey-manager"],
            ["yubikey-manager"],
            ["yubikey-manager"],
            ["ykman"],
            [],
            [],
            [],
            [
                "yubikey-manager*.deb",
                "yubikey-manager*.rpm",
                "yubikey-manager*.pkg.tar*",
                "ykman*",
            ],
            false,
        ),
        runtime(
            "brainflow",
            "BrainFlow BCI runtime",
            "BCI board streaming runtime and CLI",
            PrerequisiteKind::PythonPackage,
            ["brainflow-cli"],
            [],
            [],
            [],
            [],
            ["brainflow"],
            [],
            [],
            ["brainflow*.whl", "brainflow*.tar.gz", "brainflow-cli*"],
            false,
        ),
        runtime(
            "tobii-sdk",
            "Tobii eye tracking SDK",
            "Tobii gaze streaming runtime",
            PrerequisiteKind::VendorSdk,
            ["tobii_research"],
            [],
            [],
            [],
            [],
            ["tobii-research"],
            [],
            [],
            ["tobii*.whl", "tobii*.tar.gz", "tobii*.zip"],
            true,
        ),
        runtime(
            "pupil-labs-sdk",
            "Pupil Labs eye tracking SDK",
            "Pupil Labs realtime gaze bridge",
            PrerequisiteKind::PythonPackage,
            ["pupil_capture"],
            [],
            [],
            [],
            [],
            ["pupil-labs-realtime-api"],
            [],
            [],
            ["pupil*.whl", "pupil*.tar.gz", "pupil_capture*"],
            true,
        ),
        runtime(
            "openxr-runtime",
            "OpenXR holographic runtime",
            "OpenXR runtime for holographic and spatial displays",
            PrerequisiteKind::SystemPackage,
            ["monado-service"],
            ["monado", "openxr-utils"],
            ["monado", "openxr-loader"],
            ["monado", "openxr"],
            [],
            [],
            [],
            [],
            [
                "monado*.deb",
                "openxr*.deb",
                "monado*.rpm",
                "openxr*.rpm",
                "monado*.pkg.tar*",
            ],
            false,
        ),
        runtime(
            "whisper",
            "Whisper speech runtime",
            "Local speech-to-text model runner",
            PrerequisiteKind::PythonPackage,
            ["whisper"],
            [],
            [],
            [],
            [],
            ["openai-whisper"],
            [],
            [],
            [
                "openai_whisper*.whl",
                "whisper*.whl",
                "whisper*.tar.gz",
                "whisper*",
            ],
            false,
        ),
        runtime(
            "tesseract",
            "Tesseract OCR",
            "OCR engine for images and diagrams",
            PrerequisiteKind::SystemPackage,
            ["tesseract"],
            ["tesseract-ocr"],
            ["tesseract"],
            ["tesseract"],
            ["tesseract"],
            [],
            [],
            [],
            [
                "tesseract*.deb",
                "tesseract*.rpm",
                "tesseract*.pkg.tar*",
                "tesseract*",
            ],
            false,
        ),
        runtime(
            "piper",
            "Piper TTS",
            "Local text-to-speech synthesis runtime",
            PrerequisiteKind::PythonPackage,
            ["piper"],
            [],
            [],
            [],
            [],
            ["piper-tts"],
            [],
            [],
            ["piper*.whl", "piper*.tar.gz", "piper*.zip", "piper*"],
            false,
        ),
        runtime(
            "ollama",
            "Ollama model runner",
            "Local model serving runtime",
            PrerequisiteKind::SystemPackage,
            ["ollama"],
            [],
            [],
            [],
            ["ollama"],
            [],
            [],
            [],
            [
                "ollama*.deb",
                "ollama*.rpm",
                "ollama*.pkg.tar*",
                "ollama*.tar.gz",
                "ollama*",
            ],
            false,
        ),
    ]
}

pub fn default_airgap_bundle_plan() -> AirgapBundlePlan {
    PrerequisiteManager::new("./managed-prerequisites").airgap_bundle_plan(&[])
}

fn online_steps(spec: &RuntimePrerequisiteSpec) -> Result<Vec<PrerequisiteInstallStep>> {
    let mut steps = Vec::new();
    if let Some((manager, packages)) = detect_package_manager(spec) {
        match manager.as_str() {
            "apt-get" => {
                steps.push(step(
                    "apt metadata refresh",
                    "apt-get",
                    ["update"],
                    "online",
                    true,
                ));
                let mut args = vec!["install".to_string(), "-y".to_string()];
                args.extend(packages);
                steps.push(PrerequisiteInstallStep {
                    label: "apt package install".to_string(),
                    command: "apt-get".to_string(),
                    args,
                    source: "online".to_string(),
                    mutates_system: true,
                });
            }
            "dnf" => {
                let mut args = vec!["install".to_string(), "-y".to_string()];
                args.extend(packages);
                steps.push(PrerequisiteInstallStep {
                    label: "dnf package install".to_string(),
                    command: "dnf".to_string(),
                    args,
                    source: "online".to_string(),
                    mutates_system: true,
                });
            }
            "pacman" => {
                let mut args = vec!["-Sy".to_string(), "--noconfirm".to_string()];
                args.extend(packages);
                steps.push(PrerequisiteInstallStep {
                    label: "pacman package install".to_string(),
                    command: "pacman".to_string(),
                    args,
                    source: "online".to_string(),
                    mutates_system: true,
                });
            }
            "brew" => {
                let mut args = vec!["install".to_string()];
                args.extend(packages);
                steps.push(PrerequisiteInstallStep {
                    label: "brew package install".to_string(),
                    command: "brew".to_string(),
                    args,
                    source: "online".to_string(),
                    mutates_system: false,
                });
            }
            _ => {}
        }
    }

    if !spec.pip_packages.is_empty() && find_executable("python3").is_some() {
        let mut args = vec![
            "-m".to_string(),
            "pip".to_string(),
            "install".to_string(),
            "--user".to_string(),
        ];
        args.extend(spec.pip_packages.clone());
        steps.push(PrerequisiteInstallStep {
            label: "python package install".to_string(),
            command: "python3".to_string(),
            args,
            source: "online".to_string(),
            mutates_system: false,
        });
    }

    if !spec.cargo_packages.is_empty() && find_executable("cargo").is_some() {
        for package in &spec.cargo_packages {
            steps.push(step(
                "cargo package install",
                "cargo",
                ["install", package.as_str()],
                "online",
                false,
            ));
        }
    }

    if !spec.npm_packages.is_empty() && find_executable("npm").is_some() {
        let mut args = vec!["install".to_string(), "-g".to_string()];
        args.extend(spec.npm_packages.clone());
        steps.push(PrerequisiteInstallStep {
            label: "npm package install".to_string(),
            command: "npm".to_string(),
            args,
            source: "online".to_string(),
            mutates_system: true,
        });
    }

    if steps.is_empty() {
        anyhow::bail!("no online package manager can install {}", spec.id);
    }
    Ok(steps)
}

async fn execute_step(
    step: &PrerequisiteInstallStep,
    allow_sudo: bool,
) -> Result<CommandExecution> {
    let mut command = step.command.clone();
    let mut args = step.args.clone();
    if step.mutates_system && allow_sudo && !running_as_root() && find_executable("sudo").is_some()
    {
        args.insert(0, command);
        args.insert(0, "-n".to_string());
        command = "sudo".to_string();
    }
    let output = Command::new(&command)
        .args(&args)
        .output()
        .await
        .with_context(|| format!("failed to execute {}", step.label))?;
    let status = output.status.code().unwrap_or(-1);
    let execution = CommandExecution {
        command,
        args,
        status,
        stdout: String::from_utf8_lossy(&output.stdout).trim().to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).trim().to_string(),
    };
    if status != 0 {
        anyhow::bail!(
            "{} failed with status {}: {}",
            step.label,
            status,
            execution.stderr
        );
    }
    Ok(execution)
}

fn detect_package_manager(spec: &RuntimePrerequisiteSpec) -> Option<(String, Vec<String>)> {
    [
        ("apt-get", &spec.apt_packages),
        ("dnf", &spec.dnf_packages),
        ("pacman", &spec.pacman_packages),
        ("brew", &spec.brew_packages),
    ]
    .into_iter()
    .find_map(|(command, packages)| {
        if packages.is_empty() || find_executable(command).is_none() {
            None
        } else {
            Some((command.to_string(), packages.clone()))
        }
    })
}

fn find_offline_artifacts(spec: &RuntimePrerequisiteSpec, bundle_dirs: &[PathBuf]) -> Vec<PathBuf> {
    let mut matches = Vec::new();
    for dir in bundle_dirs {
        collect_matching_artifacts(dir, &spec.offline_artifacts, &mut matches);
        collect_matching_artifacts(&dir.join(&spec.id), &spec.offline_artifacts, &mut matches);
    }
    matches.sort();
    matches.dedup();
    matches
}

fn collect_matching_artifacts(dir: &Path, patterns: &[String], matches: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_matching_artifacts(&path, patterns, matches);
            continue;
        }
        let Some(name) = path
            .file_name()
            .map(|name| name.to_string_lossy().to_string())
        else {
            continue;
        };
        if patterns
            .iter()
            .any(|pattern| wildcard_match(pattern, &name))
        {
            matches.push(path);
        }
    }
}

fn wildcard_match(pattern: &str, value: &str) -> bool {
    if pattern == "*" {
        return true;
    }
    let pattern = pattern.to_ascii_lowercase();
    let value = value.to_ascii_lowercase();
    if !pattern.contains('*') {
        return pattern == value;
    }
    let mut cursor = 0usize;
    let starts_with_wildcard = pattern.starts_with('*');
    let ends_with_wildcard = pattern.ends_with('*');
    let parts = pattern
        .split('*')
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>();
    if parts.is_empty() {
        return true;
    }
    for (idx, part) in parts.iter().enumerate() {
        let Some(found) = value[cursor..].find(part) else {
            return false;
        };
        if idx == 0 && !starts_with_wildcard && found != 0 {
            return false;
        }
        cursor += found + part.len();
    }
    ends_with_wildcard || value.ends_with(parts.last().copied().unwrap_or_default())
}

fn step<const N: usize>(
    label: &str,
    command: &str,
    args: [&str; N],
    source: &str,
    mutates_system: bool,
) -> PrerequisiteInstallStep {
    PrerequisiteInstallStep {
        label: label.to_string(),
        command: command.to_string(),
        args: args.into_iter().map(ToOwned::to_owned).collect(),
        source: source.to_string(),
        mutates_system,
    }
}

#[allow(clippy::too_many_arguments)]
fn runtime<
    const B: usize,
    const A: usize,
    const D: usize,
    const P: usize,
    const H: usize,
    const PI: usize,
    const C: usize,
    const N: usize,
    const O: usize,
>(
    id: &str,
    display_name: &str,
    description: &str,
    kind: PrerequisiteKind,
    binary_names: [&str; B],
    apt_packages: [&str; A],
    dnf_packages: [&str; D],
    pacman_packages: [&str; P],
    brew_packages: [&str; H],
    pip_packages: [&str; PI],
    cargo_packages: [&str; C],
    npm_packages: [&str; N],
    offline_artifacts: [&str; O],
    optional: bool,
) -> RuntimePrerequisiteSpec {
    RuntimePrerequisiteSpec {
        id: id.to_string(),
        display_name: display_name.to_string(),
        description: description.to_string(),
        kind,
        binary_names: binary_names.into_iter().map(ToOwned::to_owned).collect(),
        apt_packages: apt_packages.into_iter().map(ToOwned::to_owned).collect(),
        dnf_packages: dnf_packages.into_iter().map(ToOwned::to_owned).collect(),
        pacman_packages: pacman_packages.into_iter().map(ToOwned::to_owned).collect(),
        brew_packages: brew_packages.into_iter().map(ToOwned::to_owned).collect(),
        pip_packages: pip_packages.into_iter().map(ToOwned::to_owned).collect(),
        cargo_packages: cargo_packages.into_iter().map(ToOwned::to_owned).collect(),
        npm_packages: npm_packages.into_iter().map(ToOwned::to_owned).collect(),
        offline_artifacts: offline_artifacts
            .into_iter()
            .map(ToOwned::to_owned)
            .collect(),
        optional,
    }
}

fn verify_digest(spec: &PrerequisiteSpec, digest: &str) -> Result<()> {
    if let Some(expected) = &spec.sha256 {
        if !expected.eq_ignore_ascii_case(digest) {
            anyhow::bail!(
                "checksum mismatch for {} {}: expected {}, got {}",
                spec.name,
                spec.version,
                expected,
                digest
            );
        }
    }
    Ok(())
}

async fn sha256_file(path: &Path) -> Result<String> {
    let bytes = tokio::fs::read(path).await?;
    Ok(hex::encode(Sha256::digest(bytes)))
}

fn manifest_key(name: &str, version: &str) -> String {
    format!("{}@{}", name.trim(), version.trim())
}

fn sanitize_segment(value: &str) -> String {
    value
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_') {
                ch
            } else {
                '_'
            }
        })
        .collect()
}

fn find_executable(command: &str) -> Option<PathBuf> {
    let path = env::var_os("PATH")?;
    env::split_paths(&path)
        .map(|dir| dir.join(command))
        .find(|path| path.is_file())
}

fn home_dir() -> PathBuf {
    env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

fn running_as_root() -> bool {
    std::process::Command::new("id")
        .arg("-u")
        .output()
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .map(|value| value.trim() == "0")
        .unwrap_or(false)
}

fn dedupe_existing_or_declared_dirs(dirs: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut seen = BTreeSet::new();
    dirs.into_iter()
        .filter(|path| seen.insert(path.to_string_lossy().to_string()))
        .collect()
}

fn default_true() -> bool {
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_rejects_path_traversal_chars() {
        assert_eq!(sanitize_segment("../tool/bin"), ".._tool_bin");
    }

    #[test]
    fn runtime_catalog_includes_hardware_and_ai_tools() {
        let ids = default_runtime_prerequisites()
            .into_iter()
            .map(|spec| spec.id)
            .collect::<BTreeSet<_>>();
        for required in [
            "tpm2-tools",
            "yubikey-manager",
            "brainflow",
            "tobii-sdk",
            "pupil-labs-sdk",
            "openxr-runtime",
            "whisper",
            "tesseract",
            "piper",
            "ollama",
        ] {
            assert!(ids.contains(required), "{required}");
        }
    }

    #[test]
    fn wildcard_matching_supports_bundle_artifacts() {
        assert!(wildcard_match(
            "tpm2-tools*.deb",
            "tpm2-tools_5.6_amd64.deb"
        ));
        assert!(wildcard_match("ollama*", "ollama-linux-amd64"));
        assert!(!wildcard_match("piper*.whl", "whisper.whl"));
    }

    #[tokio::test]
    async fn existing_prerequisite_is_verified_and_recorded() {
        let dir = tempfile::tempdir().unwrap();
        let manager = PrerequisiteManager::new(dir.path());
        let target = dir.path().join("rules-builtin");
        tokio::fs::write(&target, b"rules").await.unwrap();
        let digest = hex::encode(Sha256::digest(b"rules"));
        let record = manager
            .ensure(&PrerequisiteSpec {
                name: "rules".to_string(),
                version: "builtin".to_string(),
                kind: PrerequisiteKind::Ruleset,
                url: "https://example.invalid/rules".to_string(),
                sha256: Some(digest.clone()),
                executable: false,
            })
            .await
            .unwrap();

        assert_eq!(record.verified_sha256, digest);
        assert!(manager
            .manifest()
            .await
            .unwrap()
            .records
            .contains_key("rules@builtin"));
    }

    #[tokio::test]
    async fn offline_plan_uses_local_bundle_artifact() {
        let dir = tempfile::tempdir().unwrap();
        let bundle = dir.path().join("bundle");
        tokio::fs::create_dir_all(&bundle).await.unwrap();
        let artifact = bundle.join("indrajala-test-runtime");
        tokio::fs::write(&artifact, b"bin").await.unwrap();
        let manager = PrerequisiteManager::new(dir.path().join("root"));
        let spec = runtime(
            "indrajala-test-runtime",
            "Test Runtime",
            "Test runtime",
            PrerequisiteKind::Binary,
            ["indrajala-test-runtime-not-on-path"],
            [],
            [],
            [],
            [],
            [],
            [],
            [],
            ["indrajala-test-runtime"],
            false,
        );
        let report = manager
            .ensure_runtime_prerequisite(
                &spec,
                &PrerequisiteInstallOptions {
                    ids: vec![],
                    mode: PrerequisiteInstallMode::Offline,
                    dry_run: true,
                    allow_sudo: false,
                    bundle_dirs: vec![bundle],
                },
            )
            .await
            .unwrap();
        assert_eq!(report.steps[0].source, artifact.to_string_lossy());
        assert!(report.steps[0].command.contains("install"));
    }
}
