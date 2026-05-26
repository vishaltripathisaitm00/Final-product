use serde::{Deserialize, Serialize};
use wide::f32x8;

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub enum Metric {
    Cosine,
    DotProduct,
    Euclidean,
    Manhattan,
}

pub trait SimilarityMetric {
    fn distance(a: &[f32], b: &[f32]) -> f32;
    fn higher_is_better() -> bool;
}

pub struct CosineMetric;
impl SimilarityMetric for CosineMetric {
    fn distance(a: &[f32], b: &[f32]) -> f32 {
        let mut dot_simd = f32x8::ZERO;
        let mut norm_a_simd = f32x8::ZERO;
        let mut norm_b_simd = f32x8::ZERO;

        let chunks_a = a.chunks_exact(8);
        let chunks_b = b.chunks_exact(8);
        let rem_a = chunks_a.remainder();
        let rem_b = chunks_b.remainder();

        for (chunk_a, chunk_b) in chunks_a.zip(chunks_b) {
            let va = f32x8::new([
                chunk_a[0], chunk_a[1], chunk_a[2], chunk_a[3], chunk_a[4], chunk_a[5], chunk_a[6],
                chunk_a[7],
            ]);
            let vb = f32x8::new([
                chunk_b[0], chunk_b[1], chunk_b[2], chunk_b[3], chunk_b[4], chunk_b[5], chunk_b[6],
                chunk_b[7],
            ]);
            dot_simd += va * vb;
            norm_a_simd += va * va;
            norm_b_simd += vb * vb;
        }

        let mut dot = dot_simd.reduce_add();
        let mut norm_a = norm_a_simd.reduce_add();
        let mut norm_b = norm_b_simd.reduce_add();

        for (x, y) in rem_a.iter().zip(rem_b.iter()) {
            dot += x * y;
            norm_a += x * x;
            norm_b += y * y;
        }

        if norm_a == 0.0 || norm_b == 0.0 {
            return 0.0;
        }
        dot / (norm_a.sqrt() * norm_b.sqrt())
    }
    fn higher_is_better() -> bool {
        true
    }
}

pub struct EuclideanMetric;
impl SimilarityMetric for EuclideanMetric {
    fn distance(a: &[f32], b: &[f32]) -> f32 {
        let mut sum_sq_simd = f32x8::ZERO;

        let chunks_a = a.chunks_exact(8);
        let chunks_b = b.chunks_exact(8);
        let rem_a = chunks_a.remainder();
        let rem_b = chunks_b.remainder();

        for (chunk_a, chunk_b) in chunks_a.zip(chunks_b) {
            let va = f32x8::new([
                chunk_a[0], chunk_a[1], chunk_a[2], chunk_a[3], chunk_a[4], chunk_a[5], chunk_a[6],
                chunk_a[7],
            ]);
            let vb = f32x8::new([
                chunk_b[0], chunk_b[1], chunk_b[2], chunk_b[3], chunk_b[4], chunk_b[5], chunk_b[6],
                chunk_b[7],
            ]);
            let diff = va - vb;
            sum_sq_simd += diff * diff;
        }

        let mut sum_sq = sum_sq_simd.reduce_add();
        for (x, y) in rem_a.iter().zip(rem_b.iter()) {
            let diff = x - y;
            sum_sq += diff * diff;
        }
        sum_sq.sqrt()
    }
    fn higher_is_better() -> bool {
        false
    }
}

pub struct DotMetric;
impl SimilarityMetric for DotMetric {
    fn distance(a: &[f32], b: &[f32]) -> f32 {
        let mut dot_simd = f32x8::ZERO;
        let chunks_a = a.chunks_exact(8);
        let chunks_b = b.chunks_exact(8);
        let rem_a = chunks_a.remainder();
        let rem_b = chunks_b.remainder();

        for (chunk_a, chunk_b) in chunks_a.zip(chunks_b) {
            let va = f32x8::new([
                chunk_a[0], chunk_a[1], chunk_a[2], chunk_a[3], chunk_a[4], chunk_a[5], chunk_a[6],
                chunk_a[7],
            ]);
            let vb = f32x8::new([
                chunk_b[0], chunk_b[1], chunk_b[2], chunk_b[3], chunk_b[4], chunk_b[5], chunk_b[6],
                chunk_b[7],
            ]);
            dot_simd += va * vb;
        }
        let mut dot = dot_simd.reduce_add();
        for (x, y) in rem_a.iter().zip(rem_b.iter()) {
            dot += x * y;
        }
        dot
    }
    fn higher_is_better() -> bool {
        true
    }
}

pub struct ManhattanMetric;
impl SimilarityMetric for ManhattanMetric {
    fn distance(a: &[f32], b: &[f32]) -> f32 {
        let mut dist = 0.0;
        for (x, y) in a.iter().zip(b.iter()) {
            dist += (x - y).abs();
        }
        dist
    }
    fn higher_is_better() -> bool {
        false
    }
}

pub mod hnsw;
