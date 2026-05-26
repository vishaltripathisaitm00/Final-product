use std::fs;
use std::path::Path;

use anyhow::Context;
use chrono::{DateTime, Utc};
use rcgen::{CertificateParams, DistinguishedName, DnType, KeyPair};

#[derive(Debug, Clone)]
pub struct CertBundle {
    pub cert_pem: String,
    pub key_pem: String,
}

pub fn generate_self_signed(domains: &[&str], org: &str) -> anyhow::Result<CertBundle> {
    let subject_alt_names = domains
        .iter()
        .map(|domain| (*domain).to_string())
        .collect::<Vec<_>>();

    let mut params =
        CertificateParams::new(subject_alt_names).context("failed to build certificate params")?;

    let mut distinguished_name = DistinguishedName::new();
    if !org.is_empty() {
        distinguished_name.push(DnType::OrganizationName, org);
    }
    if let Some(common_name) = domains.first().copied().filter(|name| !name.is_empty()) {
        distinguished_name.push(DnType::CommonName, common_name);
    }
    params.distinguished_name = distinguished_name;

    let key_pair = KeyPair::generate().context("failed to generate private key")?;
    let cert = params
        .self_signed(&key_pair)
        .context("failed to generate self-signed certificate")?;

    Ok(CertBundle {
        cert_pem: cert.pem(),
        key_pem: key_pair.serialize_pem(),
    })
}

pub fn save_cert_bundle(
    bundle: &CertBundle,
    cert_path: &Path,
    key_path: &Path,
) -> anyhow::Result<()> {
    if let Some(parent) = cert_path
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
    {
        fs::create_dir_all(parent).with_context(|| {
            format!(
                "failed to create certificate directory {}",
                parent.display()
            )
        })?;
    }

    if let Some(parent) = key_path
        .parent()
        .filter(|path| !path.as_os_str().is_empty())
    {
        fs::create_dir_all(parent)
            .with_context(|| format!("failed to create key directory {}", parent.display()))?;
    }

    fs::write(cert_path, &bundle.cert_pem)
        .with_context(|| format!("failed to write certificate to {}", cert_path.display()))?;
    fs::write(key_path, &bundle.key_pem)
        .with_context(|| format!("failed to write private key to {}", key_path.display()))?;

    Ok(())
}

pub fn cert_expiry(_cert_pem: &str) -> Option<DateTime<Utc>> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn self_signed_bundle_contains_pem_material_and_saves_to_disk() {
        let bundle = generate_self_signed(&["indrajala.local", "localhost"], "INDRAJALA").unwrap();
        assert!(bundle.cert_pem.contains("BEGIN CERTIFICATE"));
        assert!(bundle.key_pem.contains("BEGIN"));
        assert!(cert_expiry(&bundle.cert_pem).is_none());

        let dir = tempfile::tempdir().unwrap();
        let cert_path = dir.path().join("tls").join("cert.pem");
        let key_path = dir.path().join("private").join("key.pem");
        save_cert_bundle(&bundle, &cert_path, &key_path).unwrap();
        assert_eq!(std::fs::read_to_string(cert_path).unwrap(), bundle.cert_pem);
        assert_eq!(std::fs::read_to_string(key_path).unwrap(), bundle.key_pem);
    }

    #[test]
    fn self_signed_bundle_allows_empty_org_and_no_domain() {
        let bundle = generate_self_signed(&[], "").unwrap();
        assert!(bundle.cert_pem.contains("BEGIN CERTIFICATE"));
        assert!(bundle.key_pem.contains("PRIVATE KEY"));
    }
}
