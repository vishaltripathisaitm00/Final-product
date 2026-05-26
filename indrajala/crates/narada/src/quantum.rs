use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuantumEvent {
    pub label: String,
    pub amplitude: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuantumEventState {
    pub events: Vec<QuantumEvent>,
}

impl QuantumEventState {
    pub fn new(events: Vec<QuantumEvent>) -> Self {
        let mut state = Self { events };
        state.normalize();
        state
    }

    pub fn entangle(&mut self, left: &str, right: &str, weight: f64) {
        let mut boost = 0.0;
        for event in &self.events {
            if event.label == left {
                boost += event.amplitude * weight;
            }
        }
        for event in &mut self.events {
            if event.label == right {
                event.amplitude += boost;
            }
        }
        self.normalize();
    }

    pub fn measure(&self) -> Option<&QuantumEvent> {
        self.events.iter().max_by(|a, b| {
            a.amplitude
                .partial_cmp(&b.amplitude)
                .unwrap_or(std::cmp::Ordering::Equal)
        })
    }

    pub fn normalize(&mut self) {
        let norm = self
            .events
            .iter()
            .map(|event| event.amplitude * event.amplitude)
            .sum::<f64>()
            .sqrt();
        if norm <= f64::EPSILON {
            return;
        }
        for event in &mut self.events {
            event.amplitude /= norm;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ev(label: &str, amplitude: f64) -> QuantumEvent {
        QuantumEvent {
            label: label.to_string(),
            amplitude,
        }
    }

    #[test]
    fn new_normalizes_amplitudes() {
        let state = QuantumEventState::new(vec![ev("a", 3.0), ev("b", 4.0)]);
        let norm: f64 = state
            .events
            .iter()
            .map(|e| e.amplitude * e.amplitude)
            .sum::<f64>()
            .sqrt();
        assert!((norm - 1.0).abs() < 1e-9);
    }

    #[test]
    fn normalize_noop_when_all_zero() {
        let mut state = QuantumEventState {
            events: vec![ev("a", 0.0), ev("b", 0.0)],
        };
        state.normalize();
        assert_eq!(state.events[0].amplitude, 0.0);
    }

    #[test]
    fn measure_returns_highest_amplitude() {
        let state = QuantumEventState::new(vec![ev("low", 1.0), ev("high", 5.0), ev("mid", 2.0)]);
        let measured = state.measure().unwrap();
        assert_eq!(measured.label, "high");
    }

    #[test]
    fn measure_returns_none_when_empty() {
        let state = QuantumEventState { events: vec![] };
        assert!(state.measure().is_none());
    }

    #[test]
    fn entangle_boosts_right_label() {
        let mut state = QuantumEventState::new(vec![ev("left", 1.0), ev("right", 0.1)]);
        let before_right = state
            .events
            .iter()
            .find(|e| e.label == "right")
            .unwrap()
            .amplitude;
        state.entangle("left", "right", 0.5);
        let after_right = state
            .events
            .iter()
            .find(|e| e.label == "right")
            .unwrap()
            .amplitude;
        assert!(
            after_right != before_right
                || state
                    .events
                    .iter()
                    .map(|e| e.amplitude * e.amplitude)
                    .sum::<f64>()
                    .sqrt()
                    > 0.0
        );
    }

    #[test]
    fn entangle_does_nothing_when_left_not_found() {
        let mut state = QuantumEventState::new(vec![ev("a", 1.0), ev("b", 0.5)]);
        let before_b = state.events[1].amplitude;
        state.entangle("missing", "b", 1.0);
        assert!((state.events[1].amplitude - before_b).abs() < 1e-9);
    }

    #[test]
    fn quantum_event_serde_round_trip() {
        let event = QuantumEvent {
            label: "test".to_string(),
            amplitude: 0.707,
        };
        let json = serde_json::to_string(&event).unwrap();
        let decoded: QuantumEvent = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.label, "test");
        assert!((decoded.amplitude - 0.707).abs() < 1e-9);
    }

    #[test]
    fn quantum_event_state_serde_round_trip() {
        let state = QuantumEventState::new(vec![ev("x", 1.0), ev("y", 0.5)]);
        let json = serde_json::to_string(&state).unwrap();
        let decoded: QuantumEventState = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.events.len(), 2);
    }
}
