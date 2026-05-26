use dashmap::DashMap;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use thiserror::Error;

#[derive(Error, Debug)]
pub enum SkillsError {
    #[error("Skill not found: {0}")]
    NotFound(String),
    #[error("Skill already exists: {0}")]
    AlreadyExists(String),
}

pub type Result<T> = std::result::Result<T, SkillsError>;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct SkillMeta {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: Option<String>,
}

#[derive(Clone, Debug)]
pub struct Skill {
    pub meta: SkillMeta,
    // In a full impl this would be executable code or a reference to a plugin
}

#[derive(Clone)]
pub struct SkillRegistry {
    inner: Arc<DashMap<String, Skill>>,
}

impl SkillRegistry {
    pub fn new() -> Self {
        SkillRegistry {
            inner: Arc::new(DashMap::new()),
        }
    }

    pub fn register(&self, meta: SkillMeta) -> Result<()> {
        if self.inner.contains_key(&meta.id) {
            return Err(SkillsError::AlreadyExists(meta.id));
        }
        let skill = Skill { meta };
        self.inner.insert(skill.meta.id.clone(), skill);
        Ok(())
    }

    pub fn get(&self, id: &str) -> Result<Skill> {
        self.inner
            .get(id)
            .map(|entry| entry.clone())
            .ok_or_else(|| SkillsError::NotFound(id.to_string()))
    }

    pub fn list(&self) -> Vec<SkillMeta> {
        self.inner
            .iter()
            .map(|e| e.value().meta.clone())
            .collect()
    }
}

impl Default for SkillRegistry {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn register_and_get_skill() {
        let reg = SkillRegistry::new();
        let meta = SkillMeta {
            id: "s1".into(),
            name: "Test Skill".into(),
            version: "0.1.0".into(),
            description: Some("desc".into()),
        };
        assert!(reg.register(meta.clone()).is_ok());
        let got = reg.get("s1").unwrap();
        assert_eq!(got.meta, meta);
    }

    #[test]
    fn list_skills_returns_registered() {
        let reg = SkillRegistry::new();
        for i in 0..3 {
            let meta = SkillMeta {
                id: format!("s{}", i),
                name: format!("Skill {}", i),
                version: "0.1.0".into(),
                description: None,
            };
            reg.register(meta).unwrap();
        }
        let list = reg.list();
        assert_eq!(list.len(), 3);
    }
}
