use crate::model::ConfidenceVector;

pub enum LogicOp {
    And,
    Or,
    Sequence,
}

pub struct ReasoningChainStep {
    pub description: String,
    pub confidence: ConfidenceVector,
}

pub struct ConfidencePropagator;

impl ConfidencePropagator {
    pub fn propagate(steps: &[ReasoningChainStep], op: LogicOp) -> ConfidenceVector {
        if steps.is_empty() {
            return ConfidenceVector::new(1.0, 1.0, 1.0, 1.0);
        }

        let mut res = steps[0].confidence;

        for step in &steps[1..] {
            match op {
                LogicOp::And => {
                    res.factual = res.factual.min(step.confidence.factual);
                    res.procedural = res.procedural.min(step.confidence.procedural);
                    res.contextual = res.contextual.min(step.confidence.contextual);
                    res.temporal = res.temporal.min(step.confidence.temporal);
                }
                LogicOp::Or => {
                    res.factual = res.factual.max(step.confidence.factual);
                    res.procedural = res.procedural.max(step.confidence.procedural);
                    res.contextual = res.contextual.max(step.confidence.contextual);
                    res.temporal = res.temporal.max(step.confidence.temporal);
                }
                LogicOp::Sequence => {
                    res.factual *= step.confidence.factual;
                    res.procedural *= step.confidence.procedural;
                    res.contextual *= step.confidence.contextual;
                    res.temporal *= step.confidence.temporal;
                }
            }
        }

        res
    }
}
