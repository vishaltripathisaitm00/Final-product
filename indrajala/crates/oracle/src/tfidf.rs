use std::collections::HashMap;

pub struct TfIdf {
    vocab: HashMap<String, usize>,
    idf: Vec<f64>,
    n_docs: usize,
}

impl TfIdf {
    pub fn new() -> Self {
        Self {
            vocab: HashMap::new(),
            idf: Vec::new(),
            n_docs: 0,
        }
    }
}

impl Default for TfIdf {
    fn default() -> Self {
        Self::new()
    }
}

impl TfIdf {
    pub fn fit(&mut self, corpus: &[&str]) {
        self.n_docs = corpus.len();
        let mut all_terms: Vec<String> = corpus
            .iter()
            .flat_map(|doc| tokenize(doc))
            .collect::<std::collections::HashSet<_>>()
            .into_iter()
            .collect();
        all_terms.sort();
        self.vocab = all_terms
            .iter()
            .enumerate()
            .map(|(i, t)| (t.clone(), i))
            .collect();

        let mut df = vec![0usize; self.vocab.len()];
        for doc in corpus {
            let terms: std::collections::HashSet<String> = tokenize(doc).into_iter().collect();
            for t in terms {
                if let Some(&idx) = self.vocab.get(&t) {
                    df[idx] += 1;
                }
            }
        }
        let n = self.n_docs as f64;
        self.idf = df
            .iter()
            .map(|&d| ((n + 1.0) / (d as f64 + 1.0)).ln() + 1.0)
            .collect();
    }

    pub fn transform(&self, text: &str) -> Vec<f64> {
        if self.vocab.is_empty() {
            return Vec::new();
        }
        let tokens = tokenize(text);
        let n = tokens.len() as f64;
        if n == 0.0 {
            return vec![0.0; self.vocab.len()];
        }

        let mut tf = vec![0.0f64; self.vocab.len()];
        for tok in &tokens {
            if let Some(&idx) = self.vocab.get(tok) {
                tf[idx] += 1.0 / n;
            }
        }
        tf.iter().zip(&self.idf).map(|(t, d)| t * d).collect()
    }

    pub fn add_document(&mut self, text: &str) {
        self.n_docs += 1;
        let terms: std::collections::HashSet<String> = tokenize(text).into_iter().collect();
        for term in terms {
            if !self.vocab.contains_key(&term) {
                let idx = self.vocab.len();
                self.vocab.insert(term.clone(), idx);
                self.idf.push(((self.n_docs as f64 + 1.0) / 2.0).ln() + 1.0);
            }
        }
    }

    pub fn vocab_size(&self) -> usize {
        self.vocab.len()
    }
}

pub fn cosine_similarity(a: &[f64], b: &[f64]) -> f64 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }
    let dot: f64 = a.iter().zip(b).map(|(x, y)| x * y).sum();
    let na: f64 = a.iter().map(|x| x * x).sum::<f64>().sqrt();
    let nb: f64 = b.iter().map(|x| x * x).sum::<f64>().sqrt();
    if na < 1e-12 || nb < 1e-12 {
        0.0
    } else {
        dot / (na * nb)
    }
}

pub fn tokenize(text: &str) -> Vec<String> {
    text.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .map(str::trim)
        .filter(|w| w.len() >= 3 && !STOPWORDS.contains(w))
        .map(str::to_string)
        .collect()
}

const STOPWORDS: &[&str] = &[
    "the", "and", "for", "are", "but", "not", "you", "all", "can", "her", "was", "one", "our",
    "out", "day", "get", "has", "him", "his", "how", "its", "may", "new", "now", "old", "see",
    "two", "way", "who", "did", "its", "let", "put", "say", "she", "too", "use", "when", "this",
    "that", "with", "from", "have", "been", "will", "they", "what", "your", "more", "than", "then",
    "into", "also", "each", "well", "were", "does", "such",
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokenizer_filters_stopwords_short_terms_and_punctuation() {
        let tokens = tokenize("The API, pods, and RBAC-v2 policies are failing!");
        assert_eq!(tokens, vec!["api", "pods", "rbac", "policies", "failing"]);
    }

    #[test]
    fn tfidf_fit_transform_similarity_and_incremental_vocab_are_stable() {
        let mut model = TfIdf::new();
        assert!(model.transform("anything").is_empty());

        model.fit(&[
            "kubernetes pod crashloop backoff restart",
            "rbac policy denied service account token",
            "node pressure memory eviction pod",
        ]);
        assert!(model.vocab_size() >= 14);

        let pod_vector = model.transform("pod restart crashloop");
        let security_vector = model.transform("rbac policy token");
        assert_eq!(pod_vector.len(), model.vocab_size());
        assert!(cosine_similarity(&pod_vector, &pod_vector) > 0.99);
        assert!(cosine_similarity(&pod_vector, &security_vector) < 0.2);
        assert_eq!(cosine_similarity(&pod_vector, &[]), 0.0);
        assert_eq!(cosine_similarity(&[0.0, 0.0], &[1.0, 2.0]), 0.0);

        model.add_document("istio gateway virtualservice timeout");
        assert!(model.vocab_size() >= 17);
        assert_eq!(model.transform("").len(), model.vocab_size());
    }
}
