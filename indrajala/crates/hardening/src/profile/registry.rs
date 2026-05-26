// crates/hardening/src/profile/registry.rs — INDRAJĀLA
//! In-process registry. O(1) lookup by `id`.

use dashmap::DashMap;
use indrajala_core::IndrajalaError;

use super::loader::load_builtin_profiles;
use super::schema::HardeningProfile;

pub struct HardeningProfileRegistry {
    profiles: DashMap<String, HardeningProfile>,
}

impl HardeningProfileRegistry {
    pub fn new() -> Self {
        let profiles = DashMap::new();
        let builtins = load_builtin_profiles();
        for p in builtins.profiles {
            profiles.insert(p.id.clone(), p);
        }
        Self { profiles }
    }

    pub fn list(&self) -> Vec<HardeningProfile> {
        self.profiles.iter().map(|e| e.value().clone()).collect()
    }

    pub fn get(&self, id: &str) -> Option<HardeningProfile> {
        self.profiles.get(id).map(|e| e.value().clone())
    }

    pub fn upsert(&self, profile: HardeningProfile) {
        self.profiles.insert(profile.id.clone(), profile);
    }

    pub fn upsert_from_yaml(&self, yaml: &str) -> Result<HardeningProfile, IndrajalaError> {
        let p: HardeningProfile = serde_yaml::from_str(yaml)
            .map_err(|e| IndrajalaError::Config(format!("hardening yaml: {e}")))?;
        self.upsert(p.clone());
        Ok(p)
    }

    pub fn remove(&self, id: &str) -> bool {
        self.profiles.remove(id).is_some()
    }

    pub fn len(&self) -> usize {
        self.profiles.len()
    }

    pub fn is_empty(&self) -> bool {
        self.profiles.is_empty()
    }
}

impl Default for HardeningProfileRegistry {
    fn default() -> Self {
        Self::new()
    }
}
