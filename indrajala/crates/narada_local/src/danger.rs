// crates/narada_local/src/danger.rs — INDRAJĀLA
//! Static danger classifier — pattern matching with a single compiled regex
//! set (Aho–Corasick-style alternation via the `regex` crate). O(|input|).

use once_cell::sync::Lazy;
use regex::RegexSet;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DangerLevel {
    Safe,
    Low,
    Medium,
    High,
    Critical,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DangerAnalysis {
    pub level: DangerLevel,
    pub reason: String,
    pub requires_approval: bool,
    pub predicted_impact: String,
}

static CRITICAL_PATTERNS: Lazy<RegexSet> = Lazy::new(|| {
    RegexSet::new([
        r"(?i)\brm\s+-rf\s+/\s*($|[^A-Za-z0-9_/])",
        r"(?i)\bmkfs\.",
        r"(?i)\bdd\s+if=",
        r"(?i)\bshutdown\b",
        r"(?i)\breboot\b",
        r"(?i)\bkill\s+-9\s+1\b",
        r"(?i)>\s*/etc/passwd",
        r"(?i)systemctl\s+(stop|disable)\s+etcd\b",
        r"(?i)kubectl\s+delete\s+ns\b",
        r"(?i)kubectl\s+delete\s+(node|pv|sc|crd)\b",
    ])
    .expect("CRITICAL_PATTERNS regex set")
});

static HIGH_PATTERNS: Lazy<RegexSet> = Lazy::new(|| {
    RegexSet::new([
        r"(?i)systemctl\s+(stop|disable)\s+\S+",
        r"(?i)iptables\s+-F\b",
        r"(?i)chmod\s+777\s+/(etc|var|usr)",
        r"(?i)\b(rpm\s+-e|apt(-get)?\s+remove|dnf\s+remove|yum\s+remove)\b",
        r"(?i)\buserdel\s+",
        r"(?i)\bdrop\s+database\b",
    ])
    .expect("HIGH_PATTERNS regex set")
});

static MEDIUM_PATTERNS: Lazy<RegexSet> = Lazy::new(|| {
    RegexSet::new([
        r"(?i)\bsudo\s+",
        r"(?i)\bsysctl\s+-w\b",
        r"(?i)\b(restart|reload)\b",
    ])
    .expect("MEDIUM_PATTERNS regex set")
});

pub fn analyse(command: &str) -> DangerAnalysis {
    if CRITICAL_PATTERNS.is_match(command) {
        return DangerAnalysis {
            level: DangerLevel::Critical,
            reason: "matches critical destructive pattern".into(),
            requires_approval: true,
            predicted_impact: "irreversible system or cluster damage".into(),
        };
    }
    if HIGH_PATTERNS.is_match(command) {
        return DangerAnalysis {
            level: DangerLevel::High,
            reason: "matches high-risk service / firewall / package pattern".into(),
            requires_approval: true,
            predicted_impact: "service interruption or loss of access".into(),
        };
    }
    if MEDIUM_PATTERNS.is_match(command) {
        return DangerAnalysis {
            level: DangerLevel::Medium,
            reason: "elevated-privilege operation".into(),
            requires_approval: false,
            predicted_impact: "configuration drift possible".into(),
        };
    }
    DangerAnalysis {
        level: DangerLevel::Safe,
        reason: "no dangerous pattern matched".into(),
        requires_approval: false,
        predicted_impact: "none".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rm_rf_root_is_critical() {
        let a = analyse("rm -rf / ");
        assert_eq!(a.level, DangerLevel::Critical);
        assert!(a.requires_approval);
    }

    #[test]
    fn systemctl_stop_is_high() {
        let a = analyse("systemctl stop nginx");
        assert_eq!(a.level, DangerLevel::High);
    }

    #[test]
    fn ls_is_safe() {
        let a = analyse("ls -la /tmp");
        assert_eq!(a.level, DangerLevel::Safe);
    }
}
