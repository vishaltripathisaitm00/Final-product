use chrono::{DateTime, Utc};
use semver::Version;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, VecDeque};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateUnit {
    pub name: String,
    pub current: Version,
    pub target: Version,
    pub dependencies: BTreeSet<String>,
    pub risk: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RolloutPlan {
    pub created_at: DateTime<Utc>,
    pub waves: Vec<Vec<String>>,
    pub requires_backup: bool,
}

#[derive(Debug, thiserror::Error)]
pub enum UpdatePlanError {
    #[error("dependency cycle detected")]
    DependencyCycle,
}

pub fn plan_rollout(
    units: &[UpdateUnit],
    max_wave_risk: u16,
) -> Result<RolloutPlan, UpdatePlanError> {
    let mut indegree: BTreeMap<String, usize> = BTreeMap::new();
    let mut graph: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    let mut risks: BTreeMap<String, u8> = BTreeMap::new();

    for unit in units {
        indegree.entry(unit.name.clone()).or_insert(0);
        risks.insert(unit.name.clone(), unit.risk);
        for dependency in &unit.dependencies {
            graph
                .entry(dependency.clone())
                .or_default()
                .insert(unit.name.clone());
            *indegree.entry(unit.name.clone()).or_insert(0) += 1;
            indegree.entry(dependency.clone()).or_insert(0);
        }
    }

    let mut ready = indegree
        .iter()
        .filter_map(|(name, degree)| (*degree == 0).then_some(name.clone()))
        .collect::<VecDeque<_>>();
    let mut waves = Vec::new();
    let mut visited = 0usize;

    while !ready.is_empty() {
        let mut wave = Vec::new();
        let mut risk = 0u16;
        let mut carry = VecDeque::new();
        while let Some(name) = ready.pop_front() {
            let item_risk = *risks.get(&name).unwrap_or(&1) as u16;
            if !wave.is_empty() && risk + item_risk > max_wave_risk.max(1) {
                carry.push_back(name);
                continue;
            }
            risk += item_risk;
            visited += 1;
            wave.push(name.clone());
            if let Some(children) = graph.get(&name) {
                for child in children {
                    if let Some(degree) = indegree.get_mut(child) {
                        *degree = degree.saturating_sub(1);
                        if *degree == 0 {
                            carry.push_back(child.clone());
                        }
                    }
                }
            }
        }
        ready = carry;
        if !wave.is_empty() {
            waves.push(wave);
        }
    }

    if visited != indegree.len() {
        return Err(UpdatePlanError::DependencyCycle);
    }

    Ok(RolloutPlan {
        created_at: Utc::now(),
        requires_backup: units
            .iter()
            .any(|unit| unit.target.major > unit.current.major || unit.risk >= 7),
        waves,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn orders_dependencies_before_dependents() {
        let core = UpdateUnit {
            name: "core".to_string(),
            current: Version::parse("0.1.0").unwrap(),
            target: Version::parse("0.2.0").unwrap(),
            dependencies: BTreeSet::new(),
            risk: 2,
        };
        let web = UpdateUnit {
            name: "web".to_string(),
            current: Version::parse("0.1.0").unwrap(),
            target: Version::parse("0.2.0").unwrap(),
            dependencies: BTreeSet::from(["core".to_string()]),
            risk: 2,
        };
        let plan = plan_rollout(&[web, core], 4).unwrap();
        assert_eq!(plan.waves[0], vec!["core"]);
    }
}
