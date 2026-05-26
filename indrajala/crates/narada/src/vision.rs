use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DiagramPrimitive {
    pub kind: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct VisionAnalysis {
    pub width: u32,
    pub height: u32,
    pub likely_diagram: bool,
    pub primitives: Vec<DiagramPrimitive>,
}

pub fn analyze_image_manifest(width: u32, height: u32, labels: &[String]) -> VisionAnalysis {
    let mut primitives = Vec::new();
    for label in labels {
        let lower = label.to_ascii_lowercase();
        let kind = if lower.contains("arrow") {
            "edge"
        } else if lower.contains("database") || lower.contains("bucket") {
            "storage"
        } else if lower.contains("server") || lower.contains("node") || lower.contains("pod") {
            "compute"
        } else {
            "annotation"
        };
        primitives.push(DiagramPrimitive {
            kind: kind.to_string(),
            label: label.clone(),
        });
    }
    let likely_diagram = primitives
        .iter()
        .filter(|item| item.kind != "annotation")
        .count()
        >= 2
        || labels
            .iter()
            .any(|label| label.to_ascii_lowercase().contains("architecture"));
    VisionAnalysis {
        width,
        height,
        likely_diagram,
        primitives,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn labels(ls: &[&str]) -> Vec<String> {
        ls.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn empty_labels_produces_no_primitives() {
        let analysis = analyze_image_manifest(800, 600, &[]);
        assert!(analysis.primitives.is_empty());
        assert!(!analysis.likely_diagram);
        assert_eq!(analysis.width, 800);
        assert_eq!(analysis.height, 600);
    }

    #[test]
    fn arrow_label_maps_to_edge() {
        let analysis = analyze_image_manifest(100, 100, &labels(&["ArrowRight"]));
        assert_eq!(analysis.primitives[0].kind, "edge");
    }

    #[test]
    fn database_label_maps_to_storage() {
        let analysis = analyze_image_manifest(100, 100, &labels(&["Database"]));
        assert_eq!(analysis.primitives[0].kind, "storage");
    }

    #[test]
    fn bucket_label_maps_to_storage() {
        let analysis = analyze_image_manifest(100, 100, &labels(&["S3 Bucket"]));
        assert_eq!(analysis.primitives[0].kind, "storage");
    }

    #[test]
    fn server_label_maps_to_compute() {
        let analysis = analyze_image_manifest(100, 100, &labels(&["WebServer"]));
        assert_eq!(analysis.primitives[0].kind, "compute");
    }

    #[test]
    fn node_label_maps_to_compute() {
        let analysis = analyze_image_manifest(100, 100, &labels(&["node-1"]));
        assert_eq!(analysis.primitives[0].kind, "compute");
    }

    #[test]
    fn pod_label_maps_to_compute() {
        let analysis = analyze_image_manifest(100, 100, &labels(&["my-pod"]));
        assert_eq!(analysis.primitives[0].kind, "compute");
    }

    #[test]
    fn unknown_label_maps_to_annotation() {
        let analysis = analyze_image_manifest(100, 100, &labels(&["SomeWidget"]));
        assert_eq!(analysis.primitives[0].kind, "annotation");
    }

    #[test]
    fn likely_diagram_with_two_non_annotation_primitives() {
        let analysis = analyze_image_manifest(100, 100, &labels(&["node-a", "database"]));
        assert!(analysis.likely_diagram);
    }

    #[test]
    fn not_likely_diagram_with_only_one_structural_primitive() {
        let analysis = analyze_image_manifest(100, 100, &labels(&["server", "label1"]));
        assert!(!analysis.likely_diagram); // 1 compute + 1 annotation = only 1 non-annotation, < 2 required
    }

    #[test]
    fn likely_diagram_if_architecture_keyword_present() {
        let analysis = analyze_image_manifest(100, 100, &labels(&["System Architecture Overview"]));
        assert!(analysis.likely_diagram);
    }

    #[test]
    fn vision_analysis_serde_round_trip() {
        let analysis =
            analyze_image_manifest(1920, 1080, &labels(&["arrow", "database", "server"]));
        let json = serde_json::to_string(&analysis).unwrap();
        let decoded: VisionAnalysis = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.width, 1920);
        assert_eq!(decoded.primitives.len(), 3);
    }
}
