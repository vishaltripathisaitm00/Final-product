use chrono::{DateTime, Timelike, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
pub struct Permission {
    pub resource: String,
    pub action: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Role {
    pub name: String,
    pub permissions: BTreeSet<Permission>,
    pub require_mfa: bool,
    pub allowed_hours_utc: Option<(u32, u32)>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccessContext {
    pub user: String,
    pub roles: BTreeSet<String>,
    pub permission: Permission,
    pub mfa_verified: bool,
    pub ts: DateTime<Utc>,
    pub attributes: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AccessDecision {
    pub allowed: bool,
    pub reason: String,
}

#[derive(Default)]
pub struct RbacEngine {
    roles: BTreeMap<String, Role>,
}

impl RbacEngine {
    pub fn add_role(&mut self, role: Role) {
        self.roles.insert(role.name.clone(), role);
    }

    pub fn decide(&self, ctx: &AccessContext) -> AccessDecision {
        for role_name in &ctx.roles {
            let Some(role) = self.roles.get(role_name) else {
                continue;
            };
            if role.require_mfa && !ctx.mfa_verified {
                continue;
            }
            if let Some((start, end)) = role.allowed_hours_utc {
                let hour = ctx.ts.hour();
                let in_window = if start <= end {
                    hour >= start && hour < end
                } else {
                    hour >= start || hour < end
                };
                if !in_window {
                    continue;
                }
            }
            if role.permissions.contains(&ctx.permission)
                || role.permissions.contains(&Permission {
                    resource: ctx.permission.resource.clone(),
                    action: "*".to_string(),
                })
                || role.permissions.contains(&Permission {
                    resource: "*".to_string(),
                    action: "*".to_string(),
                })
            {
                return AccessDecision {
                    allowed: true,
                    reason: format!("allowed by role {role_name}"),
                };
            }
        }
        AccessDecision {
            allowed: false,
            reason: "no matching role permission".to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn make_perm(resource: &str, action: &str) -> Permission {
        Permission {
            resource: resource.into(),
            action: action.into(),
        }
    }

    fn make_ctx(roles: &[&str], perm: Permission, mfa: bool, hour: u32) -> AccessContext {
        let ts = Utc.with_ymd_and_hms(2025, 6, 1, hour, 0, 0).unwrap();
        AccessContext {
            user: "user".into(),
            roles: roles.iter().map(|s| s.to_string()).collect(),
            permission: perm,
            mfa_verified: mfa,
            ts,
            attributes: BTreeMap::new(),
        }
    }

    #[test]
    fn denies_when_mfa_missing() {
        let mut engine = RbacEngine::default();
        engine.add_role(Role {
            name: "admin".into(),
            permissions: BTreeSet::from([make_perm("*", "*")]),
            require_mfa: true,
            allowed_hours_utc: None,
        });
        let d = engine.decide(&make_ctx(
            &["admin"],
            make_perm("platform", "delete"),
            false,
            12,
        ));
        assert!(!d.allowed);
    }

    #[test]
    fn allows_with_exact_permission() {
        let mut engine = RbacEngine::default();
        engine.add_role(Role {
            name: "viewer".into(),
            permissions: BTreeSet::from([make_perm("cluster", "read")]),
            require_mfa: false,
            allowed_hours_utc: None,
        });
        let d = engine.decide(&make_ctx(
            &["viewer"],
            make_perm("cluster", "read"),
            false,
            10,
        ));
        assert!(d.allowed);
        assert!(d.reason.contains("viewer"));
    }

    #[test]
    fn denies_when_no_matching_role_in_engine() {
        let engine = RbacEngine::default();
        let d = engine.decide(&make_ctx(
            &["admin"],
            make_perm("cluster", "delete"),
            true,
            10,
        ));
        assert!(!d.allowed);
        assert_eq!(d.reason, "no matching role permission");
    }

    #[test]
    fn denies_when_user_has_no_roles() {
        let mut engine = RbacEngine::default();
        engine.add_role(Role {
            name: "admin".into(),
            permissions: BTreeSet::from([make_perm("*", "*")]),
            require_mfa: false,
            allowed_hours_utc: None,
        });
        let d = engine.decide(&make_ctx(&[], make_perm("cluster", "delete"), true, 10));
        assert!(!d.allowed);
    }

    #[test]
    fn allows_with_resource_wildcard_action() {
        let mut engine = RbacEngine::default();
        engine.add_role(Role {
            name: "k8s-admin".into(),
            permissions: BTreeSet::from([make_perm("cluster", "*")]),
            require_mfa: false,
            allowed_hours_utc: None,
        });
        let d = engine.decide(&make_ctx(
            &["k8s-admin"],
            make_perm("cluster", "scale"),
            false,
            10,
        ));
        assert!(d.allowed);
    }

    #[test]
    fn allows_with_global_wildcard() {
        let mut engine = RbacEngine::default();
        engine.add_role(Role {
            name: "superuser".into(),
            permissions: BTreeSet::from([make_perm("*", "*")]),
            require_mfa: false,
            allowed_hours_utc: None,
        });
        let d = engine.decide(&make_ctx(
            &["superuser"],
            make_perm("anything", "anything"),
            false,
            10,
        ));
        assert!(d.allowed);
    }

    #[test]
    fn denies_outside_allowed_hours() {
        let mut engine = RbacEngine::default();
        engine.add_role(Role {
            name: "business-hours".into(),
            permissions: BTreeSet::from([make_perm("*", "*")]),
            require_mfa: false,
            allowed_hours_utc: Some((9, 17)), // 09:00–17:00
        });
        // hour = 3 — outside window
        let d = engine.decide(&make_ctx(
            &["business-hours"],
            make_perm("cluster", "read"),
            false,
            3,
        ));
        assert!(!d.allowed);
    }

    #[test]
    fn allows_inside_allowed_hours() {
        let mut engine = RbacEngine::default();
        engine.add_role(Role {
            name: "business-hours".into(),
            permissions: BTreeSet::from([make_perm("*", "*")]),
            require_mfa: false,
            allowed_hours_utc: Some((9, 17)),
        });
        let d = engine.decide(&make_ctx(
            &["business-hours"],
            make_perm("cluster", "read"),
            false,
            12,
        ));
        assert!(d.allowed);
    }

    #[test]
    fn allows_wraparound_hours_in_window() {
        // Night window: 22:00–06:00 (start > end)
        let mut engine = RbacEngine::default();
        engine.add_role(Role {
            name: "night-ops".into(),
            permissions: BTreeSet::from([make_perm("*", "*")]),
            require_mfa: false,
            allowed_hours_utc: Some((22, 6)),
        });
        let d_night = engine.decide(&make_ctx(&["night-ops"], make_perm("x", "y"), false, 23));
        assert!(d_night.allowed);
        let d_morning = engine.decide(&make_ctx(&["night-ops"], make_perm("x", "y"), false, 3));
        assert!(d_morning.allowed);
        let d_day = engine.decide(&make_ctx(&["night-ops"], make_perm("x", "y"), false, 12));
        assert!(!d_day.allowed);
    }

    #[test]
    fn allows_mfa_verified() {
        let mut engine = RbacEngine::default();
        engine.add_role(Role {
            name: "admin".into(),
            permissions: BTreeSet::from([make_perm("*", "*")]),
            require_mfa: true,
            allowed_hours_utc: None,
        });
        let d = engine.decide(&make_ctx(
            &["admin"],
            make_perm("secrets", "read"),
            true,
            10,
        ));
        assert!(d.allowed);
    }

    #[test]
    fn permission_ordering() {
        let p1 = make_perm("alpha", "read");
        let p2 = make_perm("beta", "write");
        assert!(p1 < p2);
    }

    #[test]
    fn permission_equality() {
        let p1 = make_perm("cluster", "delete");
        let p2 = make_perm("cluster", "delete");
        assert_eq!(p1, p2);
    }

    #[test]
    fn decision_equality() {
        let d1 = AccessDecision {
            allowed: true,
            reason: "ok".into(),
        };
        let d2 = AccessDecision {
            allowed: true,
            reason: "ok".into(),
        };
        assert_eq!(d1, d2);
    }

    #[test]
    fn first_matching_role_wins_in_multi_role_context() {
        let mut engine = RbacEngine::default();
        engine.add_role(Role {
            name: "read-only".into(),
            permissions: BTreeSet::from([make_perm("cluster", "read")]),
            require_mfa: false,
            allowed_hours_utc: None,
        });
        engine.add_role(Role {
            name: "write-role".into(),
            permissions: BTreeSet::from([make_perm("cluster", "write")]),
            require_mfa: false,
            allowed_hours_utc: None,
        });
        // User has both roles — the role that has the matching perm should allow
        let d = engine.decide(&make_ctx(
            &["read-only", "write-role"],
            make_perm("cluster", "write"),
            false,
            10,
        ));
        assert!(d.allowed);
    }
}
