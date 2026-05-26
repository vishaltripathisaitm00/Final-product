use crate::PlatformAdapter;
use async_trait::async_trait;
use indrajala_core::{uil::*, IndrajalaError, IndrajalaResult};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::Path;

pub struct GenericReadOnlyAdapter {
    identity: PlatformIdentity,
    endpoint: Option<String>,
    config: Value,
}

impl GenericReadOnlyAdapter {
    pub fn new(
        name: impl Into<String>,
        platform_type: PlatformType,
        endpoint: Option<String>,
        config: Value,
    ) -> Self {
        let mut identity = PlatformIdentity::new(name, platform_type);
        identity.endpoint = endpoint.clone();
        identity
            .tags
            .insert("adapter".to_string(), "generic-readonly".to_string());
        Self {
            identity,
            endpoint,
            config,
        }
    }

    pub fn from_key(
        name: impl Into<String>,
        key: &str,
        endpoint: Option<String>,
        config: Value,
    ) -> IndrajalaResult<Self> {
        let platform_type =
            platform_type_from_key(key).ok_or_else(|| IndrajalaError::NotSupported {
                platform: key.to_string(),
                feature: "generic adapter mapping".to_string(),
            })?;
        Ok(Self::new(name, platform_type, endpoint, config))
    }
}

#[async_trait]
impl PlatformAdapter for GenericReadOnlyAdapter {
    fn identity(&self) -> &PlatformIdentity {
        &self.identity
    }

    async fn ping(&self) -> IndrajalaResult<bool> {
        let Some(endpoint) = &self.endpoint else {
            return Ok(true);
        };
        let response = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(10))
            .build()
            .map_err(|error| IndrajalaError::Http(error.to_string()))?
            .get(endpoint)
            .send()
            .await
            .map_err(|error| IndrajalaError::Http(error.to_string()))?;
        Ok(response.status().is_success() || response.status().is_redirection())
    }

    async fn scan(&self) -> IndrajalaResult<PlatformSnapshot> {
        let mut platform = self.identity.clone();
        platform.tags.insert(
            "config_keys".to_string(),
            self.config
                .as_object()
                .map(|object| object.keys().cloned().collect::<Vec<_>>().join(","))
                .unwrap_or_default(),
        );
        platform
            .tags
            .insert("read_only_default".to_string(), "true".to_string());
        let mut snapshot = PlatformSnapshot::new(platform.clone());
        snapshot.scan_duration_ms = 1;
        snapshot.events.push(InfraEvent::new(
            platform.id,
            "generic-readonly-adapter",
            "DiscoveryCompleted",
            EventSeverity::Info,
            format!(
                "Generic read-only discovery completed for {:?}. Dedicated SDK adapter can provide deeper resource inventory.",
                platform.platform_type
            ),
        ));
        Ok(snapshot)
    }

    async fn collect_diagnostics(&self, output_dir: &Path) -> IndrajalaResult<()> {
        let bundle_dir = output_dir.join(format!("{}-generic", self.identity.name));
        fs::create_dir_all(&bundle_dir)?;
        fs::write(
            bundle_dir.join("diagnostics.json"),
            serde_json::to_vec_pretty(&serde_json::json!({
                "identity": self.identity,
                "endpoint": self.endpoint,
                "config_keys": self.config.as_object().map(|object| object.keys().cloned().collect::<Vec<_>>()).unwrap_or_default(),
                "read_only_default": true,
                "live_mutation_supported": false
            }))?,
        )?;
        Ok(())
    }

    async fn execute_action(
        &self,
        action: &str,
        target: &str,
        dry_run: bool,
    ) -> IndrajalaResult<String> {
        if dry_run {
            return Ok(format!(
                "Dry-run only: would execute '{}' against '{}' on {:?}; live execution requires a dedicated adapter plus approval token.",
                action, target, self.identity.platform_type
            ));
        }
        Err(IndrajalaError::NotSupported {
            platform: format!("{:?}", self.identity.platform_type),
            feature: "live mutation through generic read-only adapter".to_string(),
        })
    }
}

pub fn supported_platform_keys() -> Vec<&'static str> {
    vec![
        "kubernetes", "eks", "aks", "gke", "openshift",
        "rancher", "tanzu", "rke2", "vmware-vsphere", "linux-host",
        "argocd", "helm", "terraform", "ansible",
        "prometheus", "loki", "tempo", "grafana",
        "servicenow", "jira", "github", "gitlab"
    ]
}

pub fn platform_type_from_key(key: &str) -> Option<PlatformType> {
    let normalized = key.trim().to_ascii_lowercase().replace('-', "_");
    Some(match normalized.as_str() {
        "kubernetes" => PlatformType::Kubernetes,
        "eks" | "amazon_eks" => PlatformType::Eks,
        "aks" | "azure_aks" => PlatformType::Aks,
        "gke" => PlatformType::Gke,
        "openshift" => PlatformType::OpenShift,
        
        "rancher" => PlatformType::Unknown("rancher".to_string()),
        "tanzu" => PlatformType::Unknown("tanzu".to_string()),
        "rke2" => PlatformType::Unknown("rke2".to_string()),
        "vmware_vsphere" | "vmware-vsphere" => PlatformType::Unknown("vmware-vsphere".to_string()),
        "linux_host" | "linux-host" => PlatformType::Unknown("linux-host".to_string()),
        "argocd" | "argo-cd" => PlatformType::Unknown("argocd".to_string()),
        "helm" => PlatformType::Unknown("helm".to_string()),
        "terraform" => PlatformType::Unknown("terraform".to_string()),
        "ansible" => PlatformType::Unknown("ansible".to_string()),
        "prometheus" => PlatformType::Unknown("prometheus".to_string()),
        "loki" => PlatformType::Unknown("loki".to_string()),
        "tempo" => PlatformType::Unknown("tempo".to_string()),
        "grafana" => PlatformType::Unknown("grafana".to_string()),
        "servicenow" => PlatformType::Unknown("servicenow".to_string()),
        "jira" => PlatformType::Unknown("jira".to_string()),
        "github" => PlatformType::Unknown("github".to_string()),
        "gitlab" => PlatformType::Unknown("gitlab".to_string()),
        _ => return None,
    })
}

pub fn adapter_catalog() -> HashMap<&'static str, &'static str> {
    supported_platform_keys()
        .into_iter()
        .map(|key| (key, "generic-readonly"))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_catalog_key_maps_to_platform_type() {
        for key in supported_platform_keys() {
            assert!(platform_type_from_key(key).is_some(), "missing {key}");
        }
    }

    #[test]
    fn platform_type_from_key_returns_none_for_unknown() {
        assert!(platform_type_from_key("foobar").is_none());
        assert!(platform_type_from_key("").is_none());
    }

    #[test]
    fn platform_type_from_key_normalizes_case_and_dash() {
        assert!(platform_type_from_key("Kubernetes").is_some());
        assert!(platform_type_from_key("KUBERNETES").is_some());
        assert!(platform_type_from_key("amazon-eks").is_some());
        assert!(platform_type_from_key("Azure_AKS").is_some());
    }

    #[test]
    fn platform_type_from_key_handles_all_variants() {
        assert!(matches!(
            platform_type_from_key("kubernetes"),
            Some(PlatformType::Kubernetes)
        ));
        assert!(matches!(
            platform_type_from_key("eks"),
            Some(PlatformType::Eks)
        ));
        assert!(matches!(
            platform_type_from_key("aks"),
            Some(PlatformType::Aks)
        ));
        assert!(matches!(
            platform_type_from_key("gke"),
            Some(PlatformType::Gke)
        ));
        assert!(matches!(
            platform_type_from_key("openshift"),
            Some(PlatformType::OpenShift)
        ));
    }

    #[test]
    fn adapter_catalog_contains_all_supported_keys() {
        let catalog = catalog(); // helper check
        fn catalog() -> HashMap<&'static str, &'static str> {
            adapter_catalog()
        }
        for key in supported_platform_keys() {
            assert!(catalog.contains_key(key), "catalog missing key: {key}");
            assert_eq!(catalog[key], "generic-readonly");
        }
    }

    #[test]
    fn supported_platform_keys_contains_twenty_two_entries() {
        assert_eq!(supported_platform_keys().len(), 22);
    }
}
