use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

pub struct AccuracyTracker {
    correct_diagnoses: Arc<AtomicUsize>,
    total_diagnoses: Arc<AtomicUsize>,
}

impl Default for AccuracyTracker {
    fn default() -> Self {
        Self::new()
    }
}

impl AccuracyTracker {
    pub fn new() -> Self {
        Self {
            correct_diagnoses: Arc::new(AtomicUsize::new(0)),
            total_diagnoses: Arc::new(AtomicUsize::new(0)),
        }
    }

    pub fn record_result(&self, correct: bool) {
        self.total_diagnoses.fetch_add(1, Ordering::Relaxed);
        if correct {
            self.correct_diagnoses.fetch_add(1, Ordering::Relaxed);
        }
    }

    pub fn get_accuracy(&self) -> f64 {
        let total = self.total_diagnoses.load(Ordering::Relaxed);
        if total == 0 {
            1.0
        } else {
            self.correct_diagnoses.load(Ordering::Relaxed) as f64 / total as f64
        }
    }
}
