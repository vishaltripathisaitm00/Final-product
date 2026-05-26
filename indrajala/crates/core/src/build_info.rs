pub struct BuildInfo {
    pub version: &'static str,
    pub git_hash: &'static str,
    pub git_branch: &'static str,
    pub build_timestamp: &'static str,
}

impl BuildInfo {
    pub fn current() -> Self {
        Self {
            version: env!("INDRAJALA_VERSION"),
            git_hash: env!("INDRAJALA_GIT_HASH"),
            git_branch: env!("INDRAJALA_GIT_BRANCH"),
            build_timestamp: env!("INDRAJALA_BUILD_TIMESTAMP"),
        }
    }

    pub fn format(&self) -> String {
        format!(
            "INDRAJĀLA v{} (git: {}/{}, built: {})",
            self.version, self.git_branch, self.git_hash, self.build_timestamp
        )
    }

    pub fn debug_info(&self) -> String {
        format!(
            r#"
INDRAJĀLA Build Information
============================
Version:      {}
Git Hash:     {}
Git Branch:   {}
Built:        {}
"#,
            self.version, self.git_hash, self.git_branch, self.build_timestamp
        )
    }
}

impl std::fmt::Display for BuildInfo {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.format())
    }
}

impl std::fmt::Debug for BuildInfo {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.debug_info())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_info() -> BuildInfo {
        BuildInfo {
            version: "1.2.3",
            git_hash: "abc123def",
            git_branch: "main",
            build_timestamp: "2024-01-15T10:00:00Z",
        }
    }

    #[test]
    fn format_contains_version() {
        let info = test_info();
        let s = info.format();
        assert!(s.contains("1.2.3"));
        assert!(s.contains("abc123def"));
        assert!(s.contains("main"));
        assert!(s.contains("2024-01-15T10:00:00Z"));
    }

    #[test]
    fn debug_info_contains_all_fields() {
        let info = test_info();
        let s = info.debug_info();
        assert!(s.contains("1.2.3"));
        assert!(s.contains("abc123def"));
        assert!(s.contains("main"));
        assert!(s.contains("2024-01-15T10:00:00Z"));
        assert!(s.contains("Build Information"));
    }

    #[test]
    fn display_uses_format() {
        let info = test_info();
        let display = format!("{}", info);
        assert_eq!(display, info.format());
    }

    #[test]
    fn debug_trait_uses_debug_info() {
        let info = test_info();
        let debug = format!("{:?}", info);
        assert!(debug.contains("Build Information"));
    }
}
