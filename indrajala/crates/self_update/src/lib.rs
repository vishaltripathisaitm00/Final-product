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

    fn unit(name: &str, deps: &[&str], risk: u8) -> UpdateUnit {
        UpdateUnit {
            name: name.to_string(),
            current: Version::parse("1.0.0").unwrap(),
            target: Version::parse("1.1.0").unwrap(),
            dependencies: deps.iter().map(|d| d.to_string()).collect(),
            risk,
        }
    }

    #[test]
    fn cyclic_dependency_is_rejected() {
        let a = unit("a", &["b"], 1);
        let b = unit("b", &["a"], 1);
        assert!(matches!(
            plan_rollout(&[a, b], 100),
            Err(UpdatePlanError::DependencyCycle)
        ));
    }

    #[test]
    fn independent_units_pack_into_same_wave_when_risk_allows() {
        let a = unit("a", &[], 1);
        let b = unit("b", &[], 1);
        let c = unit("c", &[], 1);
        let plan = plan_rollout(&[a, b, c], 10).unwrap();
        assert_eq!(plan.waves.len(), 1);
        assert_eq!(plan.waves[0].len(), 3);
    }

    #[test]
    fn risk_threshold_splits_into_multiple_waves() {
        let a = unit("a", &[], 5);
        let b = unit("b", &[], 5);
        let plan = plan_rollout(&[a, b], 5).unwrap();
        assert_eq!(plan.waves.len(), 2);
    }

    #[test]
    fn major_version_bump_sets_requires_backup() {
        let risky = UpdateUnit {
            name: "db".to_string(),
            current: Version::parse("1.0.0").unwrap(),
            target: Version::parse("2.0.0").unwrap(),
            dependencies: BTreeSet::new(),
            risk: 3,
        };
        let plan = plan_rollout(&[risky], 10).unwrap();
        assert!(plan.requires_backup);
    }

    #[test]
    fn high_risk_score_sets_requires_backup() {
        let plan = plan_rollout(&[unit("svc", &[], 7)], 10).unwrap();
        assert!(plan.requires_backup);
    }

    #[test]
    fn empty_input_produces_empty_plan() {
        let plan = plan_rollout(&[], 10).unwrap();
        assert!(plan.waves.is_empty());
        assert!(!plan.requires_backup);
    }
}
