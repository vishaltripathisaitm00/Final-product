use crate::gap_detector::GapDetector;
use crate::question_formulator::QuestionFormulator;
use crate::researcher::Researcher;
use crate::storage::CuriosityStorage;
use crate::synthesizer::Synthesizer;

pub struct CuriosityDaemon {
    pub enabled: bool,
}

impl CuriosityDaemon {
    pub fn new(enabled: bool) -> Self {
        Self { enabled }
    }

    /// Triggers one complete research cycle
    pub async fn run_cycle(&self) -> usize {
        if !self.enabled {
            return 0;
        }

        let gaps = GapDetector::identify_gaps();
        let mut completed_syntheses = 0;

        for gap in gaps {
            let questions = QuestionFormulator::formulate(&gap);
            let mut all_findings = vec![];

            for question in questions {
                let findings = Researcher::research(&question).await;
                all_findings.extend(findings);
            }

            if let Some(knowledge) = Synthesizer::synthesize(&gap.id, &all_findings) {
                CuriosityStorage::save(knowledge);
                completed_syntheses += 1;
            }
        }

        completed_syntheses
    }
}
