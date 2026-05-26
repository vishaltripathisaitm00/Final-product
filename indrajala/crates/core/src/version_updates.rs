use anyhow::{Context, Result};
use semver::Version;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum UpdateSourceKind {
    CratesIo,
    GitHubReleases,
    StaticOfficialUrl,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateTarget {
    pub name: String,
    pub current_version: String,
    pub source: UpdateSourceKind,
    pub source_ref: String,
    pub official_site: String,
    pub auto_apply: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum UpdateDecision {
    Current,
    UpdateAvailable,
    InvalidCurrentVersion,
    UnknownLatestVersion,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateRecommendation {
    pub target: UpdateTarget,
    pub latest_stable_version: Option<String>,
    pub decision: UpdateDecision,
    pub reason: String,
}

#[derive(Debug, Clone)]
pub struct VersionUpdateManager {
    client: reqwest::Client,
}

impl Default for VersionUpdateManager {
    fn default() -> Self {
        Self::new()
    }
}

impl VersionUpdateManager {
    pub fn new() -> Self {
        Self {
            client: reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(30))
                .user_agent("indrajala-version-manager/0.1")
                .build()
                .unwrap_or_default(),
        }
    }

    pub async fn check(&self, target: UpdateTarget) -> UpdateRecommendation {
        let latest = match target.source {
            UpdateSourceKind::CratesIo => self.latest_crates_io(&target.source_ref).await,
            UpdateSourceKind::GitHubReleases => {
                self.latest_github_release(&target.source_ref).await
            }
            UpdateSourceKind::StaticOfficialUrl => Ok(None),
        };

        match latest {
            Ok(Some(latest_stable_version)) => compare_versions(target, latest_stable_version),
            Ok(None) => UpdateRecommendation {
                target,
                latest_stable_version: None,
                decision: UpdateDecision::UnknownLatestVersion,
                reason: "Official source did not expose a stable semver release".to_string(),
            },
            Err(error) => UpdateRecommendation {
                target,
                latest_stable_version: None,
                decision: UpdateDecision::UnknownLatestVersion,
                reason: error.to_string(),
            },
        }
    }

    pub async fn check_all(&self, targets: Vec<UpdateTarget>) -> Vec<UpdateRecommendation> {
        let mut recommendations = Vec::with_capacity(targets.len());
        for target in targets {
            recommendations.push(self.check(target).await);
        }
        recommendations
    }

    async fn latest_crates_io(&self, crate_name: &str) -> Result<Option<String>> {
        let url = format!("https://crates.io/api/v1/crates/{crate_name}");
        let response = self.client.get(&url).send().await?;
        if !response.status().is_success() {
            anyhow::bail!(
                "crates.io returned HTTP {} for {crate_name}",
                response.status()
            );
        }
        let json: serde_json::Value = response.json().await?;
        let versions = json
            .get("versions")
            .and_then(serde_json::Value::as_array)
            .context("crates.io response missing versions")?;
        Ok(versions.iter().find_map(|entry| {
            let number = entry.get("num")?.as_str()?;
            let yanked = entry
                .get("yanked")
                .and_then(serde_json::Value::as_bool)
                .unwrap_or(false);
            stable_semver(number)
                .filter(|_| !yanked)
                .map(|version| version.to_string())
        }))
    }

    async fn latest_github_release(&self, repo: &str) -> Result<Option<String>> {
        let url = format!("https://api.github.com/repos/{repo}/releases");
        let response = self.client.get(&url).send().await?;
        if !response.status().is_success() {
            anyhow::bail!("GitHub returned HTTP {} for {repo}", response.status());
        }
        let releases: Vec<serde_json::Value> = response.json().await?;
        Ok(releases.into_iter().find_map(|release| {
            let draft = release
                .get("draft")
                .and_then(serde_json::Value::as_bool)
                .unwrap_or(false);
            let prerelease = release
                .get("prerelease")
                .and_then(serde_json::Value::as_bool)
                .unwrap_or(false);
            if draft || prerelease {
                return None;
            }
            let tag = release.get("tag_name")?.as_str()?.trim_start_matches('v');
            stable_semver(tag).map(|version| version.to_string())
        }))
    }
}

pub fn default_stack_update_targets() -> Vec<UpdateTarget> {
    vec![
        UpdateTarget {
            name: "sqlx".to_string(),
            current_version: "0.8.6".to_string(),
            source: UpdateSourceKind::CratesIo,
            source_ref: "sqlx".to_string(),
            official_site: "https://crates.io/crates/sqlx".to_string(),
            auto_apply: false,
        },
        UpdateTarget {
            name: "rusqlite".to_string(),
            current_version: "0.32.1".to_string(),
            source: UpdateSourceKind::CratesIo,
            source_ref: "rusqlite".to_string(),
            official_site: "https://crates.io/crates/rusqlite".to_string(),
            auto_apply: false,
        },
        UpdateTarget {
            name: "kubectl".to_string(),
            current_version: "managed".to_string(),
            source: UpdateSourceKind::GitHubReleases,
            source_ref: "kubernetes/kubernetes".to_string(),
            official_site: "https://kubernetes.io/releases/download/".to_string(),
            auto_apply: true,
        },
        UpdateTarget {
            name: "helm".to_string(),
            current_version: "managed".to_string(),
            source: UpdateSourceKind::GitHubReleases,
            source_ref: "helm/helm".to_string(),
            official_site: "https://github.com/helm/helm/releases".to_string(),
            auto_apply: true,
        },
    ]
}

fn compare_versions(target: UpdateTarget, latest: String) -> UpdateRecommendation {
    let Some(current) = stable_semver(&target.current_version) else {
        return UpdateRecommendation {
            target,
            latest_stable_version: Some(latest),
            decision: UpdateDecision::InvalidCurrentVersion,
            reason: "Current version is not strict stable semver; manual normalization required"
                .to_string(),
        };
    };
    let Some(latest_version) = stable_semver(&latest) else {
        return UpdateRecommendation {
            target,
            latest_stable_version: Some(latest),
            decision: UpdateDecision::UnknownLatestVersion,
            reason: "Latest version is not strict stable semver".to_string(),
        };
    };
    if latest_version > current {
        UpdateRecommendation {
            target,
            latest_stable_version: Some(latest_version.to_string()),
            decision: UpdateDecision::UpdateAvailable,
            reason: "Stable update available from official source".to_string(),
        }
    } else {
        UpdateRecommendation {
            target,
            latest_stable_version: Some(latest_version.to_string()),
            decision: UpdateDecision::Current,
            reason: "Current version is already latest stable or newer".to_string(),
        }
    }
}

fn stable_semver(value: &str) -> Option<Version> {
    let version = Version::parse(value.trim().trim_start_matches('v')).ok()?;
    if version.pre.is_empty() {
        Some(version)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn demo_target(version: &str) -> UpdateTarget {
        UpdateTarget {
            name: "demo".to_string(),
            current_version: version.to_string(),
            source: UpdateSourceKind::CratesIo,
            source_ref: "demo".to_string(),
            official_site: "https://example.invalid".to_string(),
            auto_apply: false,
        }
    }

    #[test]
    fn prerelease_versions_are_rejected() {
        assert!(stable_semver("1.2.3").is_some());
        assert!(stable_semver("1.2.3-rc.1").is_none());
    }

    #[test]
    fn stable_semver_strips_v_prefix() {
        assert!(stable_semver("v2.0.0").is_some());
        assert_eq!(stable_semver("v1.2.3").unwrap().to_string(), "1.2.3");
    }

    #[test]
    fn stable_semver_rejects_invalid_strings() {
        assert!(stable_semver("not-a-version").is_none());
        assert!(stable_semver("").is_none());
    }

    #[test]
    fn update_available_is_detected() {
        let rec = compare_versions(demo_target("1.0.0"), "1.1.0".to_string());
        assert_eq!(rec.decision, UpdateDecision::UpdateAvailable);
        assert!(rec.latest_stable_version.is_some());
    }

    #[test]
    fn compare_versions_already_current() {
        let rec = compare_versions(demo_target("1.1.0"), "1.1.0".to_string());
        assert_eq!(rec.decision, UpdateDecision::Current);
    }

    #[test]
    fn compare_versions_newer_than_latest() {
        let rec = compare_versions(demo_target("2.0.0"), "1.9.9".to_string());
        assert_eq!(rec.decision, UpdateDecision::Current);
    }

    #[test]
    fn compare_versions_invalid_current() {
        let rec = compare_versions(demo_target("managed"), "1.0.0".to_string());
        assert_eq!(rec.decision, UpdateDecision::InvalidCurrentVersion);
    }

    #[test]
    fn compare_versions_invalid_latest() {
        let rec = compare_versions(demo_target("1.0.0"), "not-semver".to_string());
        assert_eq!(rec.decision, UpdateDecision::UnknownLatestVersion);
    }

    #[test]
    fn default_stack_targets_are_non_empty() {
        let targets = default_stack_update_targets();
        assert!(!targets.is_empty());
        assert!(targets.iter().any(|t| t.name == "sqlx"));
        assert!(targets.iter().any(|t| t.name == "kubectl"));
    }

    #[test]
    fn update_decision_serde_round_trip() {
        let decisions = [
            UpdateDecision::Current,
            UpdateDecision::UpdateAvailable,
            UpdateDecision::InvalidCurrentVersion,
            UpdateDecision::UnknownLatestVersion,
        ];
        for decision in &decisions {
            let s = serde_json::to_string(decision).unwrap();
            let decoded: UpdateDecision = serde_json::from_str(&s).unwrap();
            assert_eq!(&decoded, decision);
        }
    }

    #[test]
    fn update_source_kind_serde_round_trip() {
        for kind in [
            UpdateSourceKind::CratesIo,
            UpdateSourceKind::GitHubReleases,
            UpdateSourceKind::StaticOfficialUrl,
        ] {
            let s = serde_json::to_string(&kind).unwrap();
            let decoded: UpdateSourceKind = serde_json::from_str(&s).unwrap();
            assert_eq!(decoded, kind);
        }
    }

    #[test]
    fn update_target_serde_round_trip() {
        let t = demo_target("1.0.0");
        let s = serde_json::to_string(&t).unwrap();
        let decoded: UpdateTarget = serde_json::from_str(&s).unwrap();
        assert_eq!(decoded.name, "demo");
        assert_eq!(decoded.current_version, "1.0.0");
    }

    #[test]
    fn version_update_manager_new_and_default() {
        let _m1 = VersionUpdateManager::new();
        let _m2 = VersionUpdateManager::default();
    }
}
