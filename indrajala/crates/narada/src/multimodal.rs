use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum Modality {
    Text,
    Voice,
    Image,
    Diagram,
    Metric,
    Event,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MultimodalInput {
    pub modality: Modality,
    pub content_type: String,
    pub bytes: usize,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MultimodalSignal {
    pub dominant: Modality,
    pub confidence: f64,
    pub summary: String,
}

pub fn fuse_modalities(inputs: &[MultimodalInput]) -> Option<MultimodalSignal> {
    let dominant = inputs
        .iter()
        .max_by_key(|input| input.bytes.max(input.summary.len()))?;
    let total = inputs
        .iter()
        .map(|input| input.bytes.max(input.summary.len()))
        .sum::<usize>()
        .max(1);
    let confidence = dominant.bytes.max(dominant.summary.len()) as f64 / total as f64;
    let summary = inputs
        .iter()
        .map(|input| input.summary.as_str())
        .filter(|summary| !summary.is_empty())
        .collect::<Vec<_>>()
        .join(" | ");
    Some(MultimodalSignal {
        dominant: dominant.modality.clone(),
        confidence,
        summary,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text_input(bytes: usize, summary: &str) -> MultimodalInput {
        MultimodalInput {
            modality: Modality::Text,
            content_type: "text/plain".to_string(),
            bytes,
            summary: summary.to_string(),
        }
    }

    #[test]
    fn fuse_returns_none_for_empty_inputs() {
        assert!(fuse_modalities(&[]).is_none());
    }

    #[test]
    fn fuse_single_input_returns_that_modality() {
        let inputs = vec![text_input(100, "hello")];
        let signal = fuse_modalities(&inputs).unwrap();
        assert_eq!(signal.dominant, Modality::Text);
        assert!((signal.confidence - 1.0).abs() < 1e-9);
    }

    #[test]
    fn fuse_picks_largest_by_bytes() {
        let inputs = vec![
            MultimodalInput {
                modality: Modality::Voice,
                content_type: "audio".to_string(),
                bytes: 50,
                summary: "voice".to_string(),
            },
            MultimodalInput {
                modality: Modality::Image,
                content_type: "image/png".to_string(),
                bytes: 500,
                summary: "diagram".to_string(),
            },
        ];
        let signal = fuse_modalities(&inputs).unwrap();
        assert_eq!(signal.dominant, Modality::Image);
    }

    #[test]
    fn fuse_joins_non_empty_summaries() {
        let inputs = vec![
            text_input(10, "first"),
            text_input(5, ""),
            text_input(20, "third"),
        ];
        let signal = fuse_modalities(&inputs).unwrap();
        assert_eq!(signal.summary, "first | third");
    }

    #[test]
    fn modality_serde_round_trip() {
        for m in [
            Modality::Text,
            Modality::Voice,
            Modality::Image,
            Modality::Diagram,
            Modality::Metric,
            Modality::Event,
        ] {
            let s = serde_json::to_string(&m).unwrap();
            let decoded: Modality = serde_json::from_str(&s).unwrap();
            assert_eq!(decoded, m);
        }
    }

    #[test]
    fn multimodal_signal_serde_round_trip() {
        let sig = MultimodalSignal {
            dominant: Modality::Text,
            confidence: 0.8,
            summary: "test".to_string(),
        };
        let s = serde_json::to_string(&sig).unwrap();
        let decoded: MultimodalSignal = serde_json::from_str(&s).unwrap();
        assert_eq!(decoded, sig);
    }
}
