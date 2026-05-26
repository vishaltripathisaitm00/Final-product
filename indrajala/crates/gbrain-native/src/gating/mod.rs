use crate::models::EpisodicBufferEntry;
use chrono::Utc;
use std::collections::VecDeque;

pub struct CraniMemGating {
    pub episodic_buffer: VecDeque<EpisodicBufferEntry>,
    pub utility_threshold: f32,
}

impl CraniMemGating {
    pub fn new(threshold: f32) -> Self {
        Self {
            episodic_buffer: VecDeque::new(),
            utility_threshold: threshold,
        }
    }

    /// Evaluates utility_score = relevance * novelty * goal_alignment
    pub fn calculate_utility(&self, event: &str) -> f32 {
        let length = event.len();
        let relevance = if length > 20 { 0.9 } else { 0.5 };
        let novelty = if !event.contains("already") { 0.8 } else { 0.4 };
        let goal_alignment = 0.9f32; // Default baseline align

        relevance * novelty * goal_alignment
    }

    /// Process the incoming event. If utility is above threshold,
    /// it can enter the KG directly. Otherwise, it stays in episodic buffer.
    pub fn ingest_event(&mut self, event: &str) -> bool {
        let score = self.calculate_utility(event);

        let entry = EpisodicBufferEntry {
            event_text: event.to_string(),
            utility_score: score,
            timestamp: Utc::now(),
        };

        self.episodic_buffer.push_back(entry);

        // Bounded Episodic Buffer FIFO (max 1000 entries)
        if self.episodic_buffer.len() > 1000 {
            self.episodic_buffer.pop_front();
        }

        score >= self.utility_threshold
    }
}
