use std::collections::HashMap;

#[derive(Debug, Clone, Default)]
pub struct MarkovChain {
    transitions: HashMap<String, HashMap<String, f64>>,
}

impl MarkovChain {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn fit(&mut self, sequence: &[String]) {
        self.transitions.clear();

        if sequence.len() < 2 {
            return;
        }

        let mut counts: HashMap<String, HashMap<String, usize>> = HashMap::new();

        for window in sequence.windows(2) {
            let from = window[0].clone();
            let to = window[1].clone();

            *counts.entry(from).or_default().entry(to).or_insert(0) += 1;
        }

        self.transitions = counts
            .into_iter()
            .map(|(from, next_counts)| {
                let total = next_counts.values().sum::<usize>() as f64;
                let normalized = next_counts
                    .into_iter()
                    .map(|(to, count)| (to, count as f64 / total))
                    .collect();
                (from, normalized)
            })
            .collect();
    }

    pub fn train(&mut self, sequence: &[String]) {
        self.fit(sequence);
    }

    pub fn train_str(&mut self, sequence: &[&str]) {
        let owned: Vec<String> = sequence.iter().map(|item| (*item).to_string()).collect();
        self.fit(&owned);
    }

    pub fn transitions(&self) -> &HashMap<String, HashMap<String, f64>> {
        &self.transitions
    }

    pub fn transition_probability(&self, from: &str, to: &str) -> f64 {
        self.transitions
            .get(from)
            .and_then(|trans| trans.get(to))
            .copied()
            .unwrap_or(0.0)
    }

    pub fn predict_next(&self, from: &str) -> Option<String> {
        let trans = self.transitions.get(from)?;
        let mut best_state: Option<String> = None;
        let mut best_prob = f64::NEG_INFINITY;

        for (to, p) in trans {
            let tied = (*p - best_prob).abs() <= f64::EPSILON;
            let is_better = *p > best_prob
                || (tied
                    && best_state
                        .as_ref()
                        .is_none_or(|current| to.as_str() < current.as_str()));
            if is_better {
                best_prob = *p;
                best_state = Some(to.clone());
            }
        }

        best_state
    }

    pub fn sequence_probability(&self, sequence: &[String]) -> f64 {
        if sequence.len() < 2 {
            return 1.0;
        }

        sequence
            .windows(2)
            .map(|window| self.transition_probability(&window[0], &window[1]))
            .product()
    }

    pub fn generate(&self, start: &str, steps: usize) -> Vec<String> {
        let mut output = vec![start.to_string()];
        let mut current = start.to_string();

        for _ in 0..steps {
            let Some(next) = self.predict_next(&current) else {
                break;
            };
            output.push(next.clone());
            current = next;
        }

        output
    }
}

pub type MarkovModel = MarkovChain;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn markov_chain_learns_probabilities_and_generates_best_path() {
        let mut chain = MarkovChain::new();
        assert_eq!(chain.sequence_probability(&["a".to_string()]), 1.0);
        assert_eq!(chain.predict_next("a"), None);

        chain.train_str(&["normal", "high", "normal", "high", "critical"]);
        assert_eq!(chain.predict_next("normal").as_deref(), Some("high"));
        assert_eq!(chain.transition_probability("normal", "high"), 1.0);
        assert_eq!(chain.transition_probability("high", "normal"), 0.5);
        assert_eq!(chain.transition_probability("missing", "normal"), 0.0);
        assert_eq!(
            chain.generate("normal", 3),
            vec!["normal", "high", "critical"]
        );

        let sequence = vec![
            "normal".to_string(),
            "high".to_string(),
            "critical".to_string(),
        ];
        assert_eq!(chain.sequence_probability(&sequence), 0.5);
        assert!(chain.transitions().contains_key("high"));

        chain.train(&[]);
        assert!(chain.transitions().is_empty());
    }
}
