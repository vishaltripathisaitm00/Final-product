use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConversationTurn {
    pub id: Uuid,
    pub user: String,
    pub assistant: String,
    pub intent: String,
    pub ts: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct ConversationMemory {
    capacity: usize,
    turns: VecDeque<ConversationTurn>,
}

impl ConversationMemory {
    pub fn new(capacity: usize) -> Self {
        Self {
            capacity: capacity.max(1),
            turns: VecDeque::new(),
        }
    }

    pub fn push(
        &mut self,
        user: impl Into<String>,
        assistant: impl Into<String>,
        intent: impl Into<String>,
    ) {
        if self.turns.len() >= self.capacity {
            self.turns.pop_front();
        }
        self.turns.push_back(ConversationTurn {
            id: Uuid::new_v4(),
            user: user.into(),
            assistant: assistant.into(),
            intent: intent.into(),
            ts: Utc::now(),
        });
    }

    pub fn recent_context(&self, limit: usize) -> Vec<ConversationTurn> {
        self.turns.iter().rev().take(limit).cloned().collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_memory_is_empty() {
        let mem = ConversationMemory::new(5);
        let ctx = mem.recent_context(3);
        assert!(ctx.is_empty());
    }

    #[test]
    fn new_with_zero_capacity_gets_minimum_one() {
        let mut mem = ConversationMemory::new(0);
        mem.push("q", "a", "test");
        assert_eq!(mem.recent_context(10).len(), 1);
    }

    #[test]
    fn push_single_turn_visible_in_context() {
        let mut mem = ConversationMemory::new(3);
        mem.push("hello", "hi there", "greeting");
        let ctx = mem.recent_context(1);
        assert_eq!(ctx.len(), 1);
        assert_eq!(ctx[0].user, "hello");
        assert_eq!(ctx[0].assistant, "hi there");
        assert_eq!(ctx[0].intent, "greeting");
    }

    #[test]
    fn evicts_oldest_when_over_capacity() {
        let mut mem = ConversationMemory::new(2);
        mem.push("q1", "a1", "i1");
        mem.push("q2", "a2", "i2");
        mem.push("q3", "a3", "i3"); // evicts q1
        let ctx = mem.recent_context(10);
        assert_eq!(ctx.len(), 2);
        assert!(!ctx.iter().any(|t| t.user == "q1"));
    }

    #[test]
    fn recent_context_returns_newest_first() {
        let mut mem = ConversationMemory::new(5);
        mem.push("first", "a1", "i");
        mem.push("second", "a2", "i");
        mem.push("third", "a3", "i");
        let ctx = mem.recent_context(3);
        assert_eq!(ctx[0].user, "third");
        assert_eq!(ctx[2].user, "first");
    }

    #[test]
    fn recent_context_limited_by_limit() {
        let mut mem = ConversationMemory::new(10);
        for i in 0..8 {
            mem.push(format!("q{}", i), "a", "intent");
        }
        let ctx = mem.recent_context(3);
        assert_eq!(ctx.len(), 3);
    }

    #[test]
    fn conversation_turn_serde_round_trip() {
        let turn = ConversationTurn {
            id: Uuid::new_v4(),
            user: "what is kubernetes?".to_string(),
            assistant: "Kubernetes is a container orchestrator.".to_string(),
            intent: "explain".to_string(),
            ts: Utc::now(),
        };
        let json = serde_json::to_string(&turn).unwrap();
        let decoded: ConversationTurn = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.user, "what is kubernetes?");
        assert_eq!(decoded.intent, "explain");
        assert_eq!(decoded.id, turn.id);
    }
}
