//! PostgreSQL migration reconciliation.
//!
//! Scans the `migrations/` directory for numbered `.sql` files and checks which
//! ones have already been applied against the `schema_migrations` tracking table.
//! Returns the list of pending migrations so the caller can apply them or alert.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
pub struct MigrationFile {
    pub version: u32,
    pub filename: String,
    pub sql: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ReconcileReport {
    pub total_on_disk: usize,
    pub applied: Vec<u32>,
    pub pending: Vec<MigrationFile>,
    pub out_of_order: Vec<u32>,
}

impl ReconcileReport {
    pub fn is_clean(&self) -> bool {
        self.pending.is_empty() && self.out_of_order.is_empty()
    }
}

/// Load all `.sql` files from `migrations_dir`, sorted by version number.
pub fn load_migration_files(migrations_dir: &str) -> Result<Vec<MigrationFile>> {
    let mut files: Vec<MigrationFile> = Vec::new();
    let entries = std::fs::read_dir(migrations_dir)
        .with_context(|| format!("reading migrations dir: {migrations_dir}"))?;

    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.ends_with(".sql") {
            continue;
        }
        let version: u32 = name
            .split('_')
            .next()
            .and_then(|prefix| prefix.parse().ok())
            .with_context(|| format!("could not parse version from filename: {name}"))?;
        let sql = std::fs::read_to_string(entry.path())
            .with_context(|| format!("reading {name}"))?;
        files.push(MigrationFile {
            version,
            filename: name,
            sql,
        });
    }
    files.sort();
    Ok(files)
}

/// Reconcile on-disk migration files against the list of `applied` versions.
///
/// `applied` is typically retrieved via `SELECT version FROM schema_migrations
///  ORDER BY version` from the target database.
pub fn reconcile(files: Vec<MigrationFile>, applied: &[u32]) -> ReconcileReport {
    let total_on_disk = files.len();
    let applied_set: std::collections::BTreeSet<u32> = applied.iter().copied().collect();

    let pending: Vec<MigrationFile> = files
        .iter()
        .filter(|f| !applied_set.contains(&f.version))
        .cloned()
        .collect();

    // Versions in DB that do not have a corresponding file on disk.
    let on_disk_versions: std::collections::BTreeSet<u32> =
        files.iter().map(|f| f.version).collect();
    let out_of_order: Vec<u32> = applied
        .iter()
        .copied()
        .filter(|v| !on_disk_versions.contains(v))
        .collect();

    ReconcileReport {
        total_on_disk,
        applied: applied.to_vec(),
        pending,
        out_of_order,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fake_files(versions: &[u32]) -> Vec<MigrationFile> {
        versions
            .iter()
            .map(|v| MigrationFile {
                version: *v,
                filename: format!("{v:04}_test.sql"),
                sql: format!("-- migration {v}"),
            })
            .collect()
    }

    #[test]
    fn reconcile_all_applied_is_clean() {
        let files = fake_files(&[1, 2, 3]);
        let report = reconcile(files, &[1, 2, 3]);
        assert!(report.is_clean());
        assert_eq!(report.total_on_disk, 3);
    }

    #[test]
    fn reconcile_detects_pending_migration() {
        let files = fake_files(&[1, 2, 3]);
        let report = reconcile(files, &[1, 2]);
        assert!(!report.is_clean());
        assert_eq!(report.pending.len(), 1);
        assert_eq!(report.pending[0].version, 3);
    }

    #[test]
    fn reconcile_detects_out_of_order_version() {
        let files = fake_files(&[1, 2]);
        let report = reconcile(files, &[1, 2, 99]);
        assert!(!report.is_clean());
        assert!(report.out_of_order.contains(&99));
    }

    #[test]
    fn reconcile_empty_applied_all_pending() {
        let files = fake_files(&[1, 2, 3]);
        let report = reconcile(files, &[]);
        assert_eq!(report.pending.len(), 3);
    }

    #[test]
    fn load_migration_files_reads_migrations_dir() {
        // CARGO_MANIFEST_DIR is crates/storage; migrations live two levels up.
        let manifest = env!("CARGO_MANIFEST_DIR");
        let dir = format!("{manifest}/../../migrations");
        let files = load_migration_files(&dir).unwrap_or_default();
        // Expect at least 15 migrations (0001..0015).
        assert!(
            files.len() >= 15,
            "expected ≥15 migration files, found {}",
            files.len()
        );
        // All versions must be strictly increasing.
        let versions: Vec<u32> = files.iter().map(|f| f.version).collect();
        for w in versions.windows(2) {
            assert!(w[0] < w[1], "versions must be strictly increasing");
        }
    }
}
