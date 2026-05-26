//! Token-aware Context Budget System for multi-agent workflows.
//!
//! Estimates context size in tokens using `tiktoken-rs` and manages
//! pinned vs. evictable entries in `graph-flow::Context` to prevent
//! unbounded state growth.

use chrono::{DateTime, Utc};
use graph_flow::Context;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

/// Estimates the number of tokens in a text string using tiktoken-rs's cl100k_base BPE.
pub fn estimate_text_tokens(text: &str) -> usize {
    if let Ok(bpe) = tiktoken_rs::cl100k_base() {
        bpe.encode_with_special_tokens(text).len()
    } else {
        // Character-based fallback
        text.len() / 4
    }
}

/// Estimates tokens for any serializable JSON Value.
pub fn estimate_value_tokens(value: &serde_json::Value) -> usize {
    match value {
        serde_json::Value::String(s) => estimate_text_tokens(s),
        other => {
            let s = other.to_string();
            estimate_text_tokens(&s)
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompactionReport {
    pub tokens_before: usize,
    pub tokens_after: usize,
    pub evicted_keys: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct KeyHistoryEntry {
    key: String,
    timestamp: DateTime<Utc>,
}

pub struct ContextBudget {
    pinned_keys: HashSet<String>,
    max_tokens: usize,
}

impl ContextBudget {
    /// Creates a new ContextBudget with a specific maximum token threshold.
    pub fn new(max_tokens: usize) -> Self {
        let mut pinned_keys = HashSet::new();
        // Pin critical core orchestration keys
        pinned_keys.insert("goal".to_string());
        pinned_keys.insert("plan".to_string());
        pinned_keys.insert("domain".to_string());
        pinned_keys.insert("iteration".to_string());
        pinned_keys.insert("accepted".to_string());
        pinned_keys.insert("escalated".to_string());
        pinned_keys.insert("budget_key_history".to_string());

        Self {
            pinned_keys,
            max_tokens,
        }
    }

    /// Explicitly pins a key to prevent it from being evicted.
    pub fn pin_key(&mut self, key: &str) {
        self.pinned_keys.insert(key.to_string());
    }

    /// Registers a key update in the context's key history to maintain LRU order.
    pub async fn touch_key(&self, ctx: &Context, key: &str) {
        if self.pinned_keys.contains(key) {
            return;
        }

        let mut history: Vec<KeyHistoryEntry> =
            ctx.get("budget_key_history").await.unwrap_or_default();

        // Remove existing entry for this key if it exists
        history.retain(|entry| entry.key != key);

        // Append new entry with current time
        history.push(KeyHistoryEntry {
            key: key.to_string(),
            timestamp: Utc::now(),
        });

        ctx.set("budget_key_history", history).await;
    }

    /// Enforces the token budget, evicting the oldest evictable keys if needed.
    pub async fn enforce(&self, ctx: &Context) -> anyhow::Result<CompactionReport> {
        let keys = ctx.keys();
        let mut total_tokens = 0;
        let mut evictable_tokens = 0;

        // Calculate current tokens
        for key in &keys {
            if key == "budget_key_history" {
                continue;
            }
            if let Some(val) = ctx.get::<serde_json::Value>(key).await {
                let tokens = estimate_value_tokens(&val);
                total_tokens += tokens;
                if !self.pinned_keys.contains(key) {
                    evictable_tokens += tokens;
                }
            }
        }

        let tokens_before = total_tokens;

        // If we are within the budget, do nothing
        if total_tokens <= self.max_tokens {
            return Ok(CompactionReport {
                tokens_before,
                tokens_after: total_tokens,
                evicted_keys: Vec::new(),
            });
        }

        let mut evicted_keys = Vec::new();
        let mut history: Vec<KeyHistoryEntry> =
            ctx.get("budget_key_history").await.unwrap_or_default();

        // Sort history by timestamp (oldest first)
        history.sort_by_key(|entry| entry.timestamp);

        // Evict oldest entries until total_tokens is within the budget
        for entry in &history {
            if total_tokens <= self.max_tokens {
                break;
            }

            if self.pinned_keys.contains(&entry.key) {
                continue;
            }

            if let Some(val) = ctx.remove(&entry.key).await {
                let tokens = estimate_value_tokens(&val);
                total_tokens = total_tokens.saturating_sub(tokens);
                evictable_tokens = evictable_tokens.saturating_sub(tokens);
                evicted_keys.push(entry.key.clone());
            }
        }

        // Fallback: If still over budget, evict any other unpinned keys not in history
        if total_tokens > self.max_tokens {
            for key in &keys {
                if total_tokens <= self.max_tokens {
                    break;
                }

                if self.pinned_keys.contains(key) || evicted_keys.contains(key) {
                    continue;
                }

                if let Some(val) = ctx.remove(key).await {
                    let tokens = estimate_value_tokens(&val);
                    total_tokens = total_tokens.saturating_sub(tokens);
                    evicted_keys.push(key.clone());
                }
            }
        }

        // Clean up evicted keys from history
        let mut updated_history: Vec<KeyHistoryEntry> =
            ctx.get("budget_key_history").await.unwrap_or_default();
        updated_history.retain(|entry| !evicted_keys.contains(&entry.key));
        ctx.set("budget_key_history", updated_history).await;

        if !evicted_keys.is_empty() {
            tracing::info!(
                "ContextBudget: Evicted {} keys. Tokens before: {}, after: {}",
                evicted_keys.len(),
                tokens_before,
                total_tokens
            );
        }

        Ok(CompactionReport {
            tokens_before,
            tokens_after: total_tokens,
            evicted_keys,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_estimate_tokens() {
        let tokens = estimate_text_tokens("hello world");
        assert!(tokens >= 2);
    }

    #[tokio::test]
    async fn test_context_budget_eviction() {
        let ctx = Context::new();
        let budget = ContextBudget::new(20); // small budget to trigger eviction

        // Pinned key (5 tokens)
        ctx.set("goal", "Deploy some high priority services".to_string())
            .await;

        // Evictable key 1 (16 tokens)
        ctx.set(
            "large_blob_1",
            "A very very very very very very very long text string that takes lots of tokens"
                .to_string(),
        )
        .await;
        budget.touch_key(&ctx, "large_blob_1").await;

        // Evictable key 2 (12 tokens)
        ctx.set(
            "large_blob_2",
            "Another exceptionally long text string that will overflow the small token budget"
                .to_string(),
        )
        .await;
        budget.touch_key(&ctx, "large_blob_2").await;

        let report = budget.enforce(&ctx).await.unwrap();
        assert!(report.tokens_before > 20);
        assert!(report.tokens_after <= 20);
        assert!(!report.evicted_keys.is_empty());

        // The pinned key 'goal' must NOT be evicted
        let goal: Option<String> = ctx.get("goal").await;
        assert_eq!(goal, Some("Deploy some high priority services".to_string()));
    }
}
