use crate::model::ConfidenceVector;

pub enum ActionType {
    RestartPod,
    DrainNode,
    AnswerQuery,
}

pub struct ThresholdConfig;

impl ThresholdConfig {
    pub fn get_threshold(action: ActionType) -> ConfidenceVector {
        match action {
            ActionType::RestartPod => ConfidenceVector {
                factual: 0.8,
                procedural: 0.9,
                contextual: 0.7,
                temporal: 0.6,
            },
            ActionType::DrainNode => ConfidenceVector {
                factual: 0.95,
                procedural: 0.95,
                contextual: 0.9,
                temporal: 0.8,
            },
            ActionType::AnswerQuery => ConfidenceVector {
                factual: 0.7,
                procedural: 0.5,
                contextual: 0.8,
                temporal: 0.5,
            },
        }
    }

    pub fn is_allowed(action: ActionType, current: ConfidenceVector) -> bool {
        let req = Self::get_threshold(action);
        current.factual >= req.factual
            && current.procedural >= req.procedural
            && current.contextual >= req.contextual
            && current.temporal >= req.temporal
    }
}
