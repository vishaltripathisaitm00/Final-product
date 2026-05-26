//! Model catalog & intelligent routing (Neural.md Phase 7).
//!
//! Thin INDRAJĀLA-facing layer over the vendored `ai-model-directory-router`
//! crate. The 7000+-model models.dev catalog is compiled straight into the
//! binary, so routing decisions — provider/context/price filtering, fallback
//! chains, context-window fit — work fully air-gapped with no file or network
//! access at runtime.

use std::sync::OnceLock;

use ai_model_directory_router::{
    check_context_fit, fallback_chain as adr_fallback_chain, route as adr_route, ContextFit,
    FallbackChain, FallbackOptions, FlatModel, RouteQuery, RouteResult, RouterError, RouterStore,
};

static CATALOG: OnceLock<RouterStore> = OnceLock::new();

/// Process-wide handle to the embedded model catalog.
pub fn catalog() -> &'static RouterStore {
    CATALOG.get_or_init(|| {
        RouterStore::indrajala_catalog().expect("embedded models.dev catalog parses")
    })
}

/// Number of models in the embedded catalog.
pub fn model_count() -> usize {
    catalog().flat_models().len()
}

/// Select the best models for a routing query (provider, context, price …).
pub fn route(query: &RouteQuery) -> RouteResult {
    adr_route(catalog(), query)
}

/// Ordered fallback chain for a primary model, scored by similarity.
pub fn fallback_chain(primary_model: &str) -> Result<FallbackChain, RouterError> {
    adr_fallback_chain(catalog(), primary_model, &FallbackOptions::default())
}

/// Whether a prompt fits a model's context window; includes better alternatives.
pub fn context_fit(
    model_id: &str,
    prompt_tokens: u64,
    max_output: Option<u64>,
) -> Result<ContextFit, RouterError> {
    check_context_fit(catalog(), model_id, prompt_tokens, max_output)
}

/// Look up a single model by id (e.g. `"gpt-4o"`).
pub fn find_model(model_id: &str) -> Option<FlatModel> {
    catalog().find_model(model_id).cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_catalog_loads_thousands_of_models() {
        assert!(
            model_count() > 1000,
            "embedded models.dev catalog should hold thousands of models, got {}",
            model_count()
        );
    }

    #[test]
    fn route_filters_by_min_context() {
        let query = RouteQuery {
            min_context: Some(200_000),
            limit: Some(5),
            ..RouteQuery::default()
        };
        let result = route(&query);
        for model in &result.models {
            let ctx = model.limit.as_ref().and_then(|l| l.context).unwrap_or(0);
            assert!(ctx >= 200_000, "{} has context {}", model.id, ctx);
        }
    }

    #[test]
    fn fallback_and_context_fit_resolve_a_real_model() {
        // Pick any model the catalog actually carries, then exercise both APIs.
        let any = route(&RouteQuery {
            limit: Some(1),
            ..RouteQuery::default()
        });
        let model_id = any.models.first().expect("catalog is non-empty").id.clone();

        let chain = fallback_chain(&model_id).expect("fallback chain resolves");
        assert_eq!(chain.original.id, model_id);

        let fit = context_fit(&model_id, 1_000, Some(512)).expect("context fit resolves");
        assert_eq!(fit.model.id, model_id);
    }
}
