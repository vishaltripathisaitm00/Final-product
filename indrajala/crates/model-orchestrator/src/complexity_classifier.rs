#[derive(Debug, Clone)]
pub enum ComplexityClass {
    Simple,
    Medium,
    Complex,
}

pub struct ComplexityClassifier;

impl Default for ComplexityClassifier {
    fn default() -> Self {
        Self::new()
    }
}

impl ComplexityClassifier {
    pub fn new() -> Self {
        Self
    }

    pub async fn classify_complexity(&self, query: &str) -> anyhow::Result<ComplexityClass> {
        tracing::debug!("Classifying task complexity for query: {}", query);
        if query.contains("diagnose") || query.contains("error") {
            Ok(ComplexityClass::Complex)
        } else if query.contains("list") || query.contains("get") {
            Ok(ComplexityClass::Simple)
        } else {
            Ok(ComplexityClass::Medium)
        }
    }
}
