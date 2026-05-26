pub struct QueryFormulator;

impl Default for QueryFormulator {
    fn default() -> Self {
        Self::new()
    }
}

impl QueryFormulator {
    pub fn new() -> Self {
        Self
    }

    pub async fn formulate_queries(&self, error_signature: &str) -> anyhow::Result<Vec<String>> {
        tracing::debug!(
            "Formulating targeted queries for error signature: {}",
            error_signature
        );
        Ok(vec![
            format!("{} open solutions", error_signature),
            format!("{} kcs red hat issue openshift", error_signature),
        ])
    }
}
