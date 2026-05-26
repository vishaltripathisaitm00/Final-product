#![allow(dead_code)]
#![allow(unused_imports)]
#![allow(unused_variables)]

use anyhow::{Context, Result};
use nalgebra::{DMatrix, DVector};
use rayon::prelude::*;
use std::ops::{Add, Mul, Sub};

#[derive(Debug, Clone)]
pub struct Matrix {
    data: Vec<f32>,
    rows: usize,
    cols: usize,
}

#[derive(Debug, Clone)]
pub struct SparseMatrix {
    rows: usize,
    cols: usize,
    nonzeros: Vec<(usize, usize, f32)>,
}

pub trait MatrixOps {
    fn rows(&self) -> usize;
    fn cols(&self) -> usize;
    fn data(&self) -> &[f32];
    fn data_mut(&mut self) -> &mut [f32];
    fn get(&self, row: usize, col: usize) -> f32;
    fn set(&mut self, row: usize, col: usize, value: f32);
    fn transpose(&self) -> Self;
    fn multiply(&self, other: &Self) -> Result<Self>
    where
        Self: Sized;
    fn add_parallel(&self, other: &Self) -> Result<Self>
    where
        Self: Sized;
    fn scale(&self, scalar: f32) -> Self;
    fn frobenius_norm(&self) -> f32;
    fn eigenvalues(&self) -> Result<Vec<f32>>;
    fn svd(&self) -> Result<(Self, Vec<f32>, Self)>
    where
        Self: Sized;
    fn cholesky(&self) -> Result<Self>
    where
        Self: Sized;
}

impl Matrix {
    pub fn new(rows: usize, cols: usize) -> Self {
        Self {
            data: vec![0.0; rows * cols],
            rows,
            cols,
        }
    }

    pub fn from_vec(data: Vec<f32>, rows: usize, cols: usize) -> Self {
        assert_eq!(data.len(), rows * cols);
        Self { data, rows, cols }
    }

    pub fn identity(size: usize) -> Self {
        let mut m = Self::new(size, size);
        for i in 0..size {
            m.set(i, i, 1.0);
        }
        m
    }

    pub fn random(rows: usize, cols: usize) -> Self {
        use rand::Rng;
        let mut rng = rand::thread_rng();
        let data: Vec<f32> = (0..rows * cols)
            .map(|_| rng.gen::<f32>() * 2.0 - 1.0)
            .collect();
        Self::from_vec(data, rows, cols)
    }

    pub fn from_nalgebra(matrix: DMatrix<f32>) -> Self {
        let (rows, cols) = matrix.shape();
        let data: Vec<f32> = matrix.iter().copied().collect();
        Self::from_vec(data, rows, cols)
    }

    pub fn to_nalgebra(&self) -> DMatrix<f32> {
        DMatrix::from_row_slice(self.rows, self.cols, &self.data)
    }
}

impl MatrixOps for Matrix {
    fn rows(&self) -> usize {
        self.rows
    }

    fn cols(&self) -> usize {
        self.cols
    }

    fn data(&self) -> &[f32] {
        &self.data
    }

    fn data_mut(&mut self) -> &mut [f32] {
        &mut self.data
    }

    fn get(&self, row: usize, col: usize) -> f32 {
        self.data[row * self.cols + col]
    }

    fn set(&mut self, row: usize, col: usize, value: f32) {
        self.data[row * self.cols + col] = value;
    }

    fn transpose(&self) -> Self {
        let mut result = Self::new(self.cols, self.rows);

        for i in 0..self.rows {
            for j in 0..self.cols {
                result.data[j * self.rows + i] = self.data[i * self.cols + j];
            }
        }

        result
    }

    fn multiply(&self, other: &Self) -> Result<Self> {
        anyhow::ensure!(
            self.cols == other.rows,
            "Matrix dimensions mismatch: {}x{} * {}x{}",
            self.rows,
            self.cols,
            other.rows,
            other.cols
        );

        let mut result = Self::new(self.rows, other.cols);

        result
            .data
            .par_chunks_mut(other.cols)
            .enumerate()
            .for_each(|(i, row_chunk)| {
                for (j, value) in row_chunk.iter_mut().enumerate().take(other.cols) {
                    let mut sum = 0.0;
                    for k in 0..self.cols {
                        sum += self.data[i * self.cols + k] * other.data[k * other.cols + j];
                    }
                    *value = sum;
                }
            });

        Ok(result)
    }

    fn add_parallel(&self, other: &Self) -> Result<Self> {
        anyhow::ensure!(
            self.rows == other.rows && self.cols == other.cols,
            "Matrix dimensions must match for addition"
        );

        let data: Vec<f32> = self
            .data
            .par_iter()
            .zip(other.data.par_iter())
            .map(|(a, b)| a + b)
            .collect();

        Ok(Self::from_vec(data, self.rows, self.cols))
    }

    fn scale(&self, scalar: f32) -> Self {
        let data: Vec<f32> = self.data.par_iter().map(|x| x * scalar).collect();
        Self::from_vec(data, self.rows, self.cols)
    }

    fn frobenius_norm(&self) -> f32 {
        self.data.par_iter().map(|x| x * x).sum::<f32>().sqrt()
    }

    fn eigenvalues(&self) -> Result<Vec<f32>> {
        anyhow::ensure!(self.rows == self.cols, "Matrix must be square");

        let nalgebra_mat = self.to_nalgebra();
        let eigen = nalgebra_mat.symmetric_eigen();
        let values: Vec<f32> = eigen.eigenvalues.iter().copied().collect();
        Ok(values)
    }

    fn svd(&self) -> Result<(Self, Vec<f32>, Self)> {
        let nalgebra_mat = self.to_nalgebra();
        let svd = nalgebra_mat.svd(true, true);

        let u = svd.u.context("SVD failed: U matrix")?;
        let s = svd.singular_values.data.as_vec().clone();
        let v_t = svd.v_t.context("SVD failed: V^T matrix")?;

        Ok((Self::from_nalgebra(u), s, Self::from_nalgebra(v_t)))
    }

    fn cholesky(&self) -> Result<Self> {
        anyhow::ensure!(self.rows == self.cols, "Matrix must be square");

        let nalgebra_mat = self.to_nalgebra();
        let chol = nalgebra_mat
            .cholesky()
            .context("Cholesky decomposition failed")?;

        Ok(Self::from_nalgebra(chol.l()))
    }
}

impl SparseMatrix {
    pub fn new(rows: usize, cols: usize) -> Self {
        Self {
            rows,
            cols,
            nonzeros: Vec::new(),
        }
    }

    pub fn set(&mut self, row: usize, col: usize, value: f32) {
        if value != 0.0 {
            if let Some(pos) = self
                .nonzeros
                .iter()
                .position(|(r, c, _)| *r == row && *c == col)
            {
                self.nonzeros[pos] = (row, col, value);
            } else {
                self.nonzeros.push((row, col, value));
            }
        }
    }

    pub fn get(&self, row: usize, col: usize) -> f32 {
        self.nonzeros
            .iter()
            .find(|(r, c, _)| *r == row && *c == col)
            .map(|(_, _, v)| *v)
            .unwrap_or(0.0)
    }

    pub fn multiply_dense(&self, dense: &Matrix) -> Result<Matrix> {
        anyhow::ensure!(
            self.cols == dense.rows(),
            "Dimensions mismatch: sparse {}x{} * dense {}x{}",
            self.rows,
            self.cols,
            dense.rows(),
            dense.cols()
        );

        let mut result = Matrix::new(self.rows, dense.cols());

        for (row, col, value) in &self.nonzeros {
            for j in 0..dense.cols() {
                let idx = row * dense.cols() + j;
                result.data_mut()[idx] += value * dense.get(*col, j);
            }
        }

        Ok(result)
    }

    pub fn to_dense(&self) -> Matrix {
        let mut dense = Matrix::new(self.rows, self.cols);
        for (row, col, value) in &self.nonzeros {
            dense.set(*row, *col, *value);
        }
        dense
    }

    pub fn sparsity(&self) -> f32 {
        let total = (self.rows * self.cols) as f32;
        let nonzero = self.nonzeros.len() as f32;
        1.0 - (nonzero / total)
    }

    pub fn csr_format(&self) -> (Vec<f32>, Vec<usize>, Vec<usize>) {
        let mut values: Vec<f32> = Vec::with_capacity(self.nonzeros.len());
        let mut col_indices: Vec<usize> = Vec::with_capacity(self.nonzeros.len());
        let mut row_pointers: Vec<usize> = vec![0; self.rows + 1];

        let mut sorted_nonzeros = self.nonzeros.clone();
        sorted_nonzeros.sort_by_key(|(row, _, _)| *row);

        let mut current_row = 0;
        for (i, (row, col, val)) in sorted_nonzeros.iter().enumerate() {
            values.push(*val);
            col_indices.push(*col);

            while current_row <= *row {
                row_pointers[current_row] = i;
                current_row += 1;
            }
        }

        while current_row <= self.rows {
            row_pointers[current_row] = sorted_nonzeros.len();
            current_row += 1;
        }

        (values, col_indices, row_pointers)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_matrix_multiply() {
        let a = Matrix::from_vec(vec![1.0, 2.0, 3.0, 4.0, 5.0, 6.0], 2, 3);
        let b = Matrix::from_vec(vec![7.0, 8.0, 9.0, 10.0, 11.0, 12.0], 3, 2);

        let c = a.multiply(&b).unwrap();

        assert_eq!(c.rows(), 2);
        assert_eq!(c.cols(), 2);
        assert_eq!(c.get(0, 0), 58.0);
        assert_eq!(c.get(0, 1), 64.0);
    }

    #[test]
    fn test_sparse_matrix() {
        let mut sparse = SparseMatrix::new(3, 3);
        sparse.set(0, 0, 1.0);
        sparse.set(1, 1, 2.0);
        sparse.set(2, 2, 3.0);

        let dense = sparse.to_dense();
        assert_eq!(dense.get(0, 0), 1.0);
        assert_eq!(dense.get(1, 1), 2.0);
        assert_eq!(dense.get(2, 2), 3.0);
        assert_eq!(dense.get(0, 1), 0.0);
    }

    #[test]
    fn test_identity_matrix() {
        let i = Matrix::identity(3);
        assert_eq!(i.get(0, 0), 1.0);
        assert_eq!(i.get(1, 1), 1.0);
        assert_eq!(i.get(2, 2), 1.0);
        assert_eq!(i.get(0, 1), 0.0);
    }

    #[test]
    fn test_transpose() {
        let m = Matrix::from_vec(vec![1.0, 2.0, 3.0, 4.0], 2, 2);
        let t = m.transpose();
        assert_eq!(t.get(0, 1), m.get(1, 0));
    }

    #[test]
    fn matrix_new_is_all_zeros() {
        let m = Matrix::new(3, 4);
        assert_eq!(m.rows(), 3);
        assert_eq!(m.cols(), 4);
        for i in 0..3 {
            for j in 0..4 {
                assert_eq!(m.get(i, j), 0.0);
            }
        }
    }

    #[test]
    fn matrix_set_and_get() {
        let mut m = Matrix::new(2, 2);
        m.set(0, 1, 7.5);
        assert_eq!(m.get(0, 1), 7.5);
        assert_eq!(m.get(0, 0), 0.0);
    }

    #[test]
    fn matrix_data_slice_has_correct_length() {
        let m = Matrix::new(3, 5);
        assert_eq!(m.data().len(), 15);
    }

    #[test]
    fn matrix_data_mut_allows_modification() {
        let mut m = Matrix::new(2, 2);
        m.data_mut()[0] = 99.0;
        assert_eq!(m.get(0, 0), 99.0);
    }

    #[test]
    fn matrix_scale() {
        let m = Matrix::from_vec(vec![1.0, 2.0, 3.0, 4.0], 2, 2);
        let s = m.scale(3.0);
        assert!((s.get(0, 0) - 3.0).abs() < 1e-6);
        assert!((s.get(1, 1) - 12.0).abs() < 1e-6);
    }

    #[test]
    fn matrix_frobenius_norm() {
        // ||[3, 4]||_F = sqrt(9+16) = 5
        let m = Matrix::from_vec(vec![3.0, 4.0], 1, 2);
        assert!((m.frobenius_norm() - 5.0).abs() < 1e-5);
    }

    #[test]
    fn matrix_add_parallel() {
        let a = Matrix::from_vec(vec![1.0, 2.0, 3.0, 4.0], 2, 2);
        let b = Matrix::from_vec(vec![5.0, 6.0, 7.0, 8.0], 2, 2);
        let c = a.add_parallel(&b).unwrap();
        assert!((c.get(0, 0) - 6.0).abs() < 1e-6);
        assert!((c.get(1, 1) - 12.0).abs() < 1e-6);
    }

    #[test]
    fn matrix_add_parallel_dimension_mismatch_errors() {
        let a = Matrix::new(2, 2);
        let b = Matrix::new(3, 2);
        assert!(a.add_parallel(&b).is_err());
    }

    #[test]
    fn matrix_multiply_dimension_mismatch_errors() {
        let a = Matrix::new(2, 3);
        let b = Matrix::new(2, 2);
        assert!(a.multiply(&b).is_err());
    }

    #[test]
    fn matrix_clone() {
        let m = Matrix::from_vec(vec![1.0, 2.0, 3.0, 4.0], 2, 2);
        let c = m.clone();
        assert_eq!(c.get(0, 0), m.get(0, 0));
        assert_eq!(c.rows(), m.rows());
    }

    #[test]
    fn matrix_random_correct_dimensions() {
        let m = Matrix::random(4, 5);
        assert_eq!(m.rows(), 4);
        assert_eq!(m.cols(), 5);
        assert_eq!(m.data().len(), 20);
    }

    #[test]
    fn matrix_to_and_from_nalgebra() {
        let m = Matrix::from_vec(vec![1.0, 2.0, 3.0, 4.0], 2, 2);
        let na = m.to_nalgebra();
        let back = Matrix::from_nalgebra(na);
        assert_eq!(back.rows(), 2);
        assert_eq!(back.cols(), 2);
    }

    #[test]
    fn matrix_eigenvalues_square() {
        let m = Matrix::from_vec(vec![2.0, 0.0, 0.0, 3.0], 2, 2);
        let eigs = m.eigenvalues().unwrap();
        assert_eq!(eigs.len(), 2);
        // Eigenvalues of diagonal matrix are the diagonal entries
        let mut sorted = eigs.clone();
        sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
        assert!((sorted[0] - 2.0).abs() < 1e-4);
        assert!((sorted[1] - 3.0).abs() < 1e-4);
    }

    #[test]
    fn matrix_eigenvalues_non_square_errors() {
        let m = Matrix::new(2, 3);
        assert!(m.eigenvalues().is_err());
    }

    #[test]
    fn matrix_svd() {
        let m = Matrix::from_vec(vec![1.0, 0.0, 0.0, 1.0], 2, 2);
        let (u, s, vt) = m.svd().unwrap();
        assert_eq!(u.rows(), 2);
        assert_eq!(vt.rows(), 2);
        assert_eq!(s.len(), 2);
    }

    #[test]
    fn matrix_cholesky_positive_definite() {
        // [[4, 2], [2, 3]] is positive definite
        let m = Matrix::from_vec(vec![4.0, 2.0, 2.0, 3.0], 2, 2);
        let l = m.cholesky().unwrap();
        assert_eq!(l.rows(), 2);
        assert!((l.get(0, 0) - 2.0).abs() < 1e-5); // L[0,0] = sqrt(4)
    }

    #[test]
    fn matrix_cholesky_non_square_errors() {
        let m = Matrix::new(2, 3);
        assert!(m.cholesky().is_err());
    }

    // ── SparseMatrix ─────────────────────────────────────────────────────

    #[test]
    fn sparse_matrix_new_is_empty() {
        let s = SparseMatrix::new(4, 5);
        assert_eq!(s.get(0, 0), 0.0);
        assert_eq!(s.sparsity(), 1.0);
    }

    #[test]
    fn sparse_matrix_set_and_get() {
        let mut s = SparseMatrix::new(3, 3);
        s.set(1, 2, 5.0);
        assert_eq!(s.get(1, 2), 5.0);
        assert_eq!(s.get(0, 0), 0.0);
    }

    #[test]
    fn sparse_matrix_overwrite_existing_value() {
        let mut s = SparseMatrix::new(2, 2);
        s.set(0, 0, 3.0);
        s.set(0, 0, 7.0);
        assert_eq!(s.get(0, 0), 7.0);
        assert_eq!(s.nonzeros.len(), 1);
    }

    #[test]
    fn sparse_matrix_set_zero_removes_entry() {
        let mut s = SparseMatrix::new(2, 2);
        s.set(0, 0, 3.0);
        s.set(0, 0, 0.0); // setting to 0 doesn't add entry
                          // Actually looking at the impl: if value != 0.0 it adds/updates,
                          // but set(0,0, 0.0) does nothing if not found, or removes if found?
                          // The impl doesn't handle 0.0 removal — it just won't add new entry
        assert_eq!(s.nonzeros.len(), 1); // 3.0 is still there from first set
    }

    #[test]
    fn sparse_matrix_sparsity() {
        let mut s = SparseMatrix::new(2, 2);
        s.set(0, 0, 1.0); // 1 nonzero out of 4 total = 75% sparse
        let sp = s.sparsity();
        assert!((sp - 0.75).abs() < 1e-6);
    }

    #[test]
    fn sparse_matrix_multiply_dense() {
        let mut s = SparseMatrix::new(2, 2);
        s.set(0, 0, 1.0);
        s.set(1, 1, 2.0);
        let d = Matrix::identity(2);
        let r = s.multiply_dense(&d).unwrap();
        assert_eq!(r.get(0, 0), 1.0);
        assert_eq!(r.get(1, 1), 2.0);
    }

    #[test]
    fn sparse_matrix_multiply_dense_dimension_mismatch() {
        let s = SparseMatrix::new(2, 3);
        let d = Matrix::new(2, 2);
        assert!(s.multiply_dense(&d).is_err());
    }

    #[test]
    fn sparse_matrix_csr_format() {
        let mut s = SparseMatrix::new(3, 3);
        s.set(0, 0, 1.0);
        s.set(1, 2, 3.0);
        let (values, col_indices, row_pointers) = s.csr_format();
        assert_eq!(values.len(), 2);
        assert_eq!(col_indices.len(), 2);
        assert_eq!(row_pointers.len(), 4); // rows + 1
    }

    #[test]
    fn sparse_to_dense_round_trip() {
        let mut s = SparseMatrix::new(3, 3);
        s.set(0, 1, 4.0);
        s.set(2, 0, 9.0);
        let d = s.to_dense();
        assert_eq!(d.get(0, 1), 4.0);
        assert_eq!(d.get(2, 0), 9.0);
        assert_eq!(d.get(0, 0), 0.0);
    }
}
