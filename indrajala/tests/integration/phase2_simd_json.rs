use indrajala_core::{FastJsonParser, StreamingJsonParser, BatchJsonParser, JsonPathExt};

#[test]
fn test_simd_json_parsing_speed() {
    let json_data = r#"{"items": [{"id": 1, "name": "test1"}, {"id": 2, "name": "test2"}]}"#;
    let mut parser = FastJsonParser::new();
    let mut buffer = FastJsonParser::pad_buffer(json_data);
    
    let value = parser.parse_value(&mut buffer).unwrap();
    assert!(value.get("items").is_some());
}

#[test]
fn test_json_path_navigation() {
    let json_data = r#"{"nested": {"deep": {"value": 42}}}"#;
    let mut parser = FastJsonParser::new();
    let mut buffer = FastJsonParser::pad_buffer(json_data);
    
    let value = parser.parse_value(&mut buffer).unwrap();
    let found = value.path("nested.deep.value").and_then(|v| v.as_i64());
    assert_eq!(found, Some(42));
}

#[test]
fn test_batch_processing() {
    let json_docs = vec![
        r#"{"cpu": 45, "memory": 80}"#,
        r#"{"cpu": 60, "memory": 70}"#,
        r#"{"cpu": 30, "memory": 50}"#,
    ];
    
    let mut batch = BatchJsonParser::new(4);
    let results: Vec<_> = json_docs.iter()
        .map(|doc| {
            let mut buffer = FastJsonParser::pad_buffer(doc);
            batch.parse_value(&mut buffer).ok()
        })
        .collect();
    
    assert_eq!(results.len(), 3);
    assert!(results.iter().all(|r| r.is_some()));
}

#[test]
fn test_streaming_parser() {
    let chunks = vec![
        r#"{"items": ["#,
        r#"{"id": 1}, {"id": 2},"#,
        r#"{"id": 3}]}"#,
    ];
    
    let mut stream = StreamingJsonParser::new(1024);
    
    for chunk in chunks {
        stream.feed(chunk.as_bytes());
    }
    
    assert!(stream.has_complete_value());
}

#[test]
fn test_performance_regression() {
    use std::time::Instant;
    
    let large_json = format!(r#"{{"items": [{}]}}"#, 
        (0..1000).map(|i| format!(r#"{{"id": {}, "value": "test{}"}}"#, i, i))
            .collect::<Vec<_>>()
            .join(", "));
    
    let mut parser = FastJsonParser::new();
    let mut buffer = FastJsonParser::pad_buffer(&large_json);
    
    let start = Instant::now();
    let _ = parser.parse_value(&mut buffer).unwrap();
    let simd_time = start.elapsed();
    
    let start = Instant::now();
    let _: serde_json::Value = serde_json::from_str(&large_json).unwrap();
    let serde_time = start.elapsed();
    
    println!("simd-json: {:?}, serde_json: {:?}", simd_time, serde_time);
    assert!(simd_time < serde_time * 2, "simd-json should be faster than 2x serde_json time");
}
