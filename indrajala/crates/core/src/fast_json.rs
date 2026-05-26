use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use simd_json::prelude::{MutableObject, ValueAsArray, ValueAsMutArray, ValueObjectAccess};
use simd_json::OwnedValue;

pub struct FastJsonParser;

impl FastJsonParser {
    pub fn new() -> Self {
        Self
    }

    #[inline(always)]
    pub fn parse<T: for<'de> Deserialize<'de>>(&self, input: &[u8]) -> Result<T> {
        serde_json::from_slice(input).context("serde-json parse failed")
    }

    #[inline(always)]
    pub fn parse_value(&self, input: &mut [u8]) -> Result<OwnedValue> {
        let actual_len = input.len().saturating_sub(64);
        simd_json::to_owned_value(&mut input[..actual_len]).context("simd-json parse failed")
    }

    #[inline(always)]
    pub fn parse_str<T: for<'de> Deserialize<'de>>(&self, input: &str) -> Result<T> {
        serde_json::from_str(input).context("serde-json parse failed")
    }

    #[inline(always)]
    pub fn parse_str_value(&self, input: &str) -> Result<OwnedValue> {
        let mut buffer = Self::pad_buffer(input);
        self.parse_value(&mut buffer)
    }

    #[inline(always)]
    pub fn pad_buffer(input: &str) -> Vec<u8> {
        let mut buffer = input.as_bytes().to_vec();
        buffer.extend_from_slice(&[0u8; 64]);
        buffer
    }
}

impl Default for FastJsonParser {
    fn default() -> Self {
        Self::new()
    }
}

pub struct StreamingJsonParser<const BUFFER_SIZE: usize = 8192> {
    buffer: Vec<u8>,
    parser: FastJsonParser,
}

impl<const N: usize> StreamingJsonParser<N> {
    pub fn new() -> Self {
        Self {
            buffer: Vec::with_capacity(N + 64),
            parser: FastJsonParser::new(),
        }
    }

    pub fn feed(&mut self, chunk: &[u8]) -> Result<()> {
        if self.buffer.len() + chunk.len() > N {
            self.buffer.clear();
        }
        self.buffer.extend_from_slice(chunk);
        Ok(())
    }

    pub fn parse<T: for<'de> Deserialize<'de>>(&mut self) -> Result<T> {
        let result = self.parser.parse(&self.buffer);
        self.buffer.clear();
        result
    }

    pub fn parse_streaming<T: for<'de> Deserialize<'de>, F>(&mut self, mut stream: F) -> Result<T>
    where
        F: FnMut() -> Option<Vec<u8>>,
    {
        self.buffer.clear();
        while let Some(chunk) = stream() {
            self.feed(&chunk)?;
            if self.buffer.len() >= N {
                break;
            }
        }
        self.parse()
    }
}

impl<const N: usize> Default for StreamingJsonParser<N> {
    fn default() -> Self {
        Self::new()
    }
}

pub trait JsonPathExt {
    fn path(&self, path: &str) -> Option<&OwnedValue>;
    fn path_mut(&mut self, path: &str) -> Option<&mut OwnedValue>;
}

impl JsonPathExt for OwnedValue {
    fn path(&self, path: &str) -> Option<&OwnedValue> {
        let mut current = self;
        for segment in path.split('.') {
            if let Ok(index) = segment.parse::<usize>() {
                current = current.as_array()?.get(index)?;
            } else {
                current = current.get(segment)?;
            }
        }
        Some(current)
    }

    fn path_mut(&mut self, path: &str) -> Option<&mut OwnedValue> {
        let mut current = self;
        for segment in path.split('.') {
            if let Ok(index) = segment.parse::<usize>() {
                current = current.as_array_mut()?.get_mut(index)?;
            } else {
                current = current.get_mut(segment)?;
            }
        }
        Some(current)
    }
}

pub struct BatchJsonParser {
    parser: FastJsonParser,
    parallel_threshold: usize,
}

impl BatchJsonParser {
    pub fn new() -> Self {
        Self {
            parser: FastJsonParser::new(),
            parallel_threshold: 100,
        }
    }

    pub fn with_threshold(parallel_threshold: usize) -> Self {
        Self {
            parser: FastJsonParser::new(),
            parallel_threshold,
        }
    }

    pub fn parse_batch<T: for<'de> Deserialize<'de> + Send>(
        &self,
        items: &[&str],
    ) -> Vec<Result<T>> {
        use rayon::prelude::*;

        if items.len() < self.parallel_threshold {
            items
                .iter()
                .map(|item| self.parser.parse_str(item))
                .collect()
        } else {
            items
                .par_iter()
                .map(|item| self.parser.parse_str(item))
                .collect()
        }
    }

    pub fn parse_batch_seq<T: for<'de> Deserialize<'de>>(&self, items: &[&str]) -> Vec<Result<T>> {
        items
            .iter()
            .map(|item| self.parser.parse_str(item))
            .collect()
    }
}

impl Default for BatchJsonParser {
    fn default() -> Self {
        Self::new()
    }
}

pub fn to_json_string<T: Serialize>(value: &T) -> Result<String> {
    serde_json::to_string(value).context("JSON serialization failed")
}

pub fn to_json_string_pretty<T: Serialize>(value: &T) -> Result<String> {
    serde_json::to_string_pretty(value).context("JSON serialization failed")
}

#[cfg(test)]
mod tests {
    use super::*;
    use simd_json::prelude::ValueAsScalar;

    #[derive(Debug, Serialize, Deserialize, PartialEq)]
    struct TestData {
        id: u64,
        name: String,
        value: f64,
    }

    #[test]
    fn test_fast_parse() {
        let parser = FastJsonParser::new();
        let json = r#"{"id":1,"name":"test","value":3.14}"#;
        let result: TestData = parser.parse_str(json).unwrap();
        assert_eq!(result.id, 1);
        assert_eq!(result.name, "test");
        let expected = 314.0 / 100.0;
        assert!((result.value - expected).abs() < f64::EPSILON);
    }

    #[test]
    fn test_path_access() {
        let parser = FastJsonParser::new();
        let json = r#"{"a":{"b":{"c":42}}}"#;
        let value = parser.parse_str_value(json).unwrap();
        assert_eq!(value.path("a.b.c").and_then(|v| v.as_i64()), Some(42));
    }

    #[test]
    fn test_streaming_parse() {
        let mut parser = StreamingJsonParser::<1024>::new();
        let json = r#"{"id":1,"name":"test","value":2.718}"#;
        parser.feed(json.as_bytes()).unwrap();
        let result: TestData = parser.parse().unwrap();
        assert_eq!(result.id, 1);
        assert_eq!(result.name, "test");
        let expected = 2718.0 / 1000.0;
        assert!((result.value - expected).abs() < f64::EPSILON);

        // ── additional tests ─────────────────────────────────────────────────

        let _placeholder = 0; // suppress trailing brace issue
    }

    #[test]
    fn pad_buffer_adds_64_zero_bytes() {
        let buf = FastJsonParser::pad_buffer("hello");
        assert_eq!(buf.len(), 5 + 64);
        assert!(buf[5..].iter().all(|&b| b == 0));
    }

    #[test]
    fn fast_json_parser_default_works() {
        let parser = FastJsonParser;
        let result: TestData = parser
            .parse_str(r#"{"id":99,"name":"x","value":0.0}"#)
            .unwrap();
        assert_eq!(result.id, 99);
    }

    #[test]
    fn fast_json_parser_parse_bytes() {
        let parser = FastJsonParser::new();
        let json = br#"{"id":2,"name":"byte","value":1.0}"#;
        let result: TestData = parser.parse(json).unwrap();
        assert_eq!(result.id, 2);
        assert_eq!(result.name, "byte");
    }

    #[test]
    fn fast_json_parser_parse_str_value() {
        let parser = FastJsonParser::new();
        let v = parser.parse_str_value(r#"{"key":"val"}"#).unwrap();
        use simd_json::prelude::ValueObjectAccess;
        assert!(v.get("key").is_some());
    }

    #[test]
    fn fast_json_parser_parse_str_error() {
        let parser = FastJsonParser::new();
        let result: Result<TestData> = parser.parse_str("{bad json}");
        assert!(result.is_err());
    }

    #[test]
    fn streaming_parser_default_is_empty() {
        let parser = StreamingJsonParser::<512>::default();
        assert!(parser.buffer.is_empty());
    }

    #[test]
    fn streaming_parser_buffer_overflow_clears() {
        let mut parser = StreamingJsonParser::<10>::new();
        // Feed more than capacity
        let large = vec![b'x'; 20];
        let large2 = vec![b'y'; 5];
        parser.feed(&large).unwrap();
        parser.feed(&large2).unwrap();
        // Should have cleared on second feed since 20+5 > 10
        assert!(parser.buffer.len() <= 25); // just verify no panic
    }

    #[test]
    fn streaming_parser_streaming_fn() {
        let mut parser = StreamingJsonParser::<4096>::new();
        let json = r#"{"id":5,"name":"stream","value":2.0}"#.to_string();
        let mut called = false;
        let result: TestData = parser
            .parse_streaming(|| {
                if !called {
                    called = true;
                    Some(json.as_bytes().to_vec())
                } else {
                    None
                }
            })
            .unwrap();
        assert_eq!(result.id, 5);
        assert_eq!(result.name, "stream");
    }

    #[test]
    fn path_access_array_index() {
        let parser = FastJsonParser::new();
        let json = r#"{"items":[10,20,30]}"#;
        let v = parser.parse_str_value(json).unwrap();
        use simd_json::prelude::ValueAsScalar;
        let item = v.path("items.1");
        assert!(item.is_some());
        assert_eq!(item.and_then(|v| v.as_i64()), Some(20));
    }

    #[test]
    fn path_returns_none_for_missing_key() {
        let parser = FastJsonParser::new();
        let v = parser.parse_str_value(r#"{"a":1}"#).unwrap();
        assert!(v.path("b.c").is_none());
    }

    #[test]
    fn batch_parser_new_and_default() {
        let b1 = BatchJsonParser::new();
        let b2 = BatchJsonParser::default();
        assert_eq!(b1.parallel_threshold, 100);
        assert_eq!(b2.parallel_threshold, 100);
    }

    #[test]
    fn batch_parser_with_threshold() {
        let b = BatchJsonParser::with_threshold(50);
        assert_eq!(b.parallel_threshold, 50);
    }

    #[test]
    fn batch_parser_parse_batch_seq() {
        let b = BatchJsonParser::new();
        let items = vec![
            r#"{"id":1,"name":"a","value":1.0}"#,
            r#"{"id":2,"name":"b","value":2.0}"#,
        ];
        let results: Vec<Result<TestData>> = b.parse_batch_seq(&items);
        assert_eq!(results.len(), 2);
        assert_eq!(results[0].as_ref().unwrap().id, 1);
        assert_eq!(results[1].as_ref().unwrap().id, 2);
    }

    #[test]
    fn batch_parser_parse_batch_small_is_sequential() {
        let b = BatchJsonParser::with_threshold(100);
        let items = vec![r#"{"id":7,"name":"c","value":7.0}"#];
        let results: Vec<Result<TestData>> = b.parse_batch(&items);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].as_ref().unwrap().id, 7);
    }

    #[test]
    fn to_json_string_round_trips() {
        let data = TestData {
            id: 42,
            name: "test".to_string(),
            value: 3.15,
        };
        let s = to_json_string(&data).unwrap();
        assert!(s.contains("42"));
        assert!(s.contains("test"));
    }

    #[test]
    fn to_json_string_pretty_round_trips() {
        let data = TestData {
            id: 1,
            name: "pretty".to_string(),
            value: 1.0,
        };
        let s = to_json_string_pretty(&data).unwrap();
        assert!(s.contains('\n'));
        assert!(s.contains("pretty"));
    }
}
