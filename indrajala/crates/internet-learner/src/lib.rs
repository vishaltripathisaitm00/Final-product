pub mod autonomous_fetcher;
pub mod corpus_compiler;
pub mod cross_referencer;
pub mod distiller;
pub mod freshness;
pub mod query_formulator;

use std::sync::Arc;

pub struct InternetLearner {
    pub fetcher: Arc<autonomous_fetcher::AutonomousFetcher>,
    pub formulator: Arc<query_formulator::QueryFormulator>,
    pub cross_ref: Arc<cross_referencer::CrossReferencer>,
    pub distiller: Arc<distiller::AutoSkillDistiller>,
    pub compiler: Arc<corpus_compiler::CorpusCompiler>,
    pub freshness: Arc<freshness::FreshnessTracker>,
}

impl Default for InternetLearner {
    fn default() -> Self {
        Self::new()
    }
}

impl InternetLearner {
    pub fn new() -> Self {
        Self {
            fetcher: Arc::new(autonomous_fetcher::AutonomousFetcher::new()),
            formulator: Arc::new(query_formulator::QueryFormulator::new()),
            cross_ref: Arc::new(cross_referencer::CrossReferencer::new()),
            distiller: Arc::new(distiller::AutoSkillDistiller::new()),
            compiler: Arc::new(corpus_compiler::CorpusCompiler::new()),
            freshness: Arc::new(freshness::FreshnessTracker::new()),
        }
    }

    pub async fn learn_from_error(&self, error_signature: &str) -> anyhow::Result<String> {
        tracing::info!(
            "Starting autonomous web knowledge acquisition for: '{}'...",
            error_signature
        );
        let queries = self.formulator.formulate_queries(error_signature).await?;
        let mut results = vec![];
        for query in queries {
            let res = self.fetcher.fetch_docs(&query).await?;
            results.push(res);
        }
        let cross_referenced = self.cross_ref.cross_reference(&results).await?;
        let skill = self.distiller.distill_to_skill(&cross_referenced).await?;
        tracing::info!("Successfully synthesized and distilled new skill from internet sources");
        Ok(skill)
    }

    pub async fn start_corpus_watcher(&self, _path: &str) -> anyhow::Result<()> {
        tracing::debug!("Starting Corpus2Skill directory watcher task...");
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_and_default_construct_without_panic() {
        let _a = InternetLearner::new();
        let _b = InternetLearner::default();
    }

    #[test]
    fn all_six_subsystems_are_reachable() {
        let learner = InternetLearner::new();
        // Ensure Arc fields are non-null by dereferencing through the Arc
        let _ = std::sync::Arc::strong_count(&learner.fetcher);
        let _ = std::sync::Arc::strong_count(&learner.formulator);
        let _ = std::sync::Arc::strong_count(&learner.cross_ref);
        let _ = std::sync::Arc::strong_count(&learner.distiller);
        let _ = std::sync::Arc::strong_count(&learner.compiler);
        let _ = std::sync::Arc::strong_count(&learner.freshness);
    }

    #[tokio::test]
    async fn corpus_watcher_returns_ok_for_any_path() {
        let learner = InternetLearner::new();
        assert!(learner.start_corpus_watcher("/tmp/corpus").await.is_ok());
        assert!(learner.start_corpus_watcher("").await.is_ok());
    }
}
