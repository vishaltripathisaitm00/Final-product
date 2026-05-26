//! Kanban Board Adapter for Plane re-brand sync and state synchronization
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::{PgPool, Row};
use uuid::Uuid;
use chrono::{DateTime, Utc};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KanbanCard {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub board_id: Uuid,
    pub column_id: Uuid,
    pub card_type: String,
    pub title: String,
    pub description: Option<String>,
    pub severity: String,
    pub priority: String,
    pub status: String,
    pub autonomy_level: String,
    pub risk_score: i32,
    pub affected_cluster: Option<String>,
    pub affected_namespace: Option<String>,
    pub affected_service: Option<String>,
    pub root_cause_hypothesis: Option<String>,
    pub suggested_fix: Option<String>,
    pub rollback_plan: Option<String>,
    pub evidence: Value,
    pub created_at: DateTime<Utc>,
}

pub struct KanbanAdapter {
    pool: PgPool,
}

impl KanbanAdapter {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// Bootstraps standard boards (Incident, Engineering, Automation) and columns if they do not exist
    pub async fn bootstrap_boards(&self, tenant_id: Uuid) -> Result<(), sqlx::Error> {
        // 1. Create Incident Board if not exists
        let board_id = match sqlx::query(
            "INSERT INTO kanban_boards (tenant_id, name, board_type) 
             VALUES ($1, 'Incident Board', 'operations') 
             ON CONFLICT DO NOTHING 
             RETURNING id"
        )
        .bind(tenant_id)
        .fetch_optional(&self.pool)
        .await? {
            Some(row) => row.get::<Uuid, _>("id"),
            None => {
                // Fetch existing one
                sqlx::query("SELECT id FROM kanban_boards WHERE name = 'Incident Board' AND tenant_id = $1")
                    .bind(tenant_id)
                    .fetch_one(&self.pool)
                    .await?
                    .get::<Uuid, _>("id")
            }
        };

        // 2. Add columns in order
        let columns = vec![
            "Signal Inbox", "Triaged", "Investigating", "RCA Found", 
            "Fix Planning", "Sandbox Testing", "Approval Needed", 
            "Approved", "Applying Fix", "Recovery Watch", "Resolved", 
            "Postmortem", "Learning"
        ];

        for (idx, col_name) in columns.into_iter().enumerate() {
            sqlx::query(
                "INSERT INTO kanban_columns (board_id, name, sort_order) 
                 VALUES ($1, $2, $3) 
                 ON CONFLICT DO NOTHING"
            )
            .bind(board_id)
            .bind(col_name)
            .bind(idx as i32)
            .execute(&self.pool)
            .await?;
        }

        Ok(())
    }

    /// Creates a new card on the board
    pub async fn create_card(
        &self,
        tenant_id: Uuid,
        card_type: &str,
        title: &str,
        description: Option<&str>,
        severity: &str,
        affected_cluster: Option<&str>,
        affected_namespace: Option<&str>,
        affected_service: Option<&str>,
    ) -> Result<KanbanCard, sqlx::Error> {
        // Find Incident Board & its first column (Signal Inbox)
        let board_row = sqlx::query("SELECT id FROM kanban_boards WHERE tenant_id = $1 AND name = 'Incident Board'")
            .bind(tenant_id)
            .fetch_one(&self.pool)
            .await?;
        let board_id: Uuid = board_row.get("id");

        let column_row = sqlx::query("SELECT id FROM kanban_columns WHERE board_id = $1 ORDER BY sort_order ASC LIMIT 1")
            .bind(board_id)
            .fetch_one(&self.pool)
            .await?;
        let column_id: Uuid = column_row.get("id");

        let card_id = Uuid::new_v4();
        let empty_json = serde_json::json!({});

        sqlx::query(
            "INSERT INTO kanban_cards (
                id, tenant_id, board_id, column_id, card_type, title, description,
                severity, priority, status, autonomy_level, risk_score,
                affected_cluster, affected_namespace, affected_service,
                evidence, acceptance_criteria, metadata
             ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, 'p2', 'Signal Inbox', 'L2', 0,
                $9, $10, $11, $12, '[]', '{}'
             )"
        )
        .bind(card_id)
        .bind(tenant_id)
        .bind(board_id)
        .bind(column_id)
        .bind(card_type)
        .bind(title)
        .bind(description)
        .bind(severity)
        .bind(affected_cluster)
        .bind(affected_namespace)
        .bind(affected_service)
        .bind(&empty_json)
        .execute(&self.pool)
        .await?;

        // Log creation event
        self.add_card_event(card_id, "card_created", "system", "System", "Card initialized in Signal Inbox column").await?;

        Ok(KanbanCard {
            id: card_id,
            tenant_id,
            board_id,
            column_id,
            card_type: card_type.to_string(),
            title: title.to_string(),
            description: description.map(|s| s.to_string()),
            severity: severity.to_string(),
            priority: "p2".to_string(),
            status: "Signal Inbox".to_string(),
            autonomy_level: "L2".to_string(),
            risk_score: 0,
            affected_cluster: affected_cluster.map(|s| s.to_string()),
            affected_namespace: affected_namespace.map(|s| s.to_string()),
            affected_service: affected_service.map(|s| s.to_string()),
            root_cause_hypothesis: None,
            suggested_fix: None,
            rollback_plan: None,
            evidence: empty_json,
            created_at: Utc::now(),
        })
    }

    /// Moves a card to a different column by name
    pub async fn move_card(&self, card_id: Uuid, target_column_name: &str) -> Result<(), sqlx::Error> {
        // Fetch column ID
        let col_row = sqlx::query(
            "SELECT c.id FROM kanban_columns c
             JOIN kanban_cards kc ON kc.board_id = c.board_id
             WHERE kc.id = $1 AND c.name = $2"
        )
        .bind(card_id)
        .bind(target_column_name)
        .fetch_one(&self.pool)
        .await?;
        let column_id: Uuid = col_row.get("id");

        sqlx::query("UPDATE kanban_cards SET column_id = $1, status = $2, updated_at = now() WHERE id = $3")
            .bind(column_id)
            .bind(target_column_name)
            .bind(card_id)
            .execute(&self.pool)
            .await?;

        // Log card movement event
        let msg = format!("Moved to column: {}", target_column_name);
        self.add_card_event(card_id, "column_moved", "system", "WorkflowEngine", &msg).await?;

        Ok(())
    }

    /// Add a diagnostic timeline log event to the card
    pub async fn add_card_event(
        &self,
        card_id: Uuid,
        event_type: &str,
        actor_type: &str,
        actor_id: &str,
        message: &str,
    ) -> Result<Uuid, sqlx::Error> {
        let event_id = Uuid::new_v4();
        sqlx::query(
            "INSERT INTO card_events (id, card_id, event_type, actor_type, actor_id, message) 
             VALUES ($1, $2, $3, $4, $5, $6)"
        )
        .bind(event_id)
        .bind(card_id)
        .bind(event_type)
        .bind(actor_type)
        .bind(actor_id)
        .bind(message)
        .execute(&self.pool)
        .await?;

        Ok(event_id)
    }

    /// Append dynamic evidence data to the card
    pub async fn add_evidence(&self, card_id: Uuid, key: &str, val: Value) -> Result<(), sqlx::Error> {
        sqlx::query(
            "UPDATE kanban_cards 
             SET evidence = jsonb_set(evidence, ARRAY[$2], $3, true), updated_at = now() 
             WHERE id = $1"
        )
        .bind(card_id)
        .bind(key)
        .bind(val)
        .execute(&self.pool)
        .await?;

        Ok(())
    }
}
