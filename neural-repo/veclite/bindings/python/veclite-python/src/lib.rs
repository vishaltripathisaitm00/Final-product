use pyo3::prelude::*;
use veclite_db::VecLite as CoreVecLite;

#[pyclass]
struct VecLite {
    inner: CoreVecLite,
}

#[pymethods]
impl VecLite {
    #[new]
    fn new(path: &str) -> PyResult<Self> {
        let inner = CoreVecLite::open(path)
            .map_err(|e| pyo3::exceptions::PyRuntimeError::new_err(e.to_string()))?;
        Ok(Self { inner })
    }

    #[pyo3(signature = (id, vector, metadata=None))]
    fn insert(&mut self, id: &str, vector: Vec<f32>, metadata: Option<String>) -> PyResult<()> {
        let meta_val = match metadata {
            Some(s) => Some(
                serde_json::from_str(&s)
                    .map_err(|e| pyo3::exceptions::PyValueError::new_err(e.to_string()))?,
            ),
            None => None,
        };
        self.inner
            .insert(id, vector, meta_val)
            .map_err(|e| pyo3::exceptions::PyRuntimeError::new_err(e.to_string()))?;
        Ok(())
    }

    #[pyo3(signature = (query, k))]
    fn search(&self, query: Vec<f32>, k: usize) -> PyResult<Vec<(String, f32, Option<String>)>> {
        let results = self
            .inner
            .search(&query, k)
            .map_err(|e| pyo3::exceptions::PyRuntimeError::new_err(e.to_string()))?;

        let out = results
            .into_iter()
            .map(|r| {
                let meta_str = r.metadata.map(|v| v.to_string());
                (r.id, r.score, meta_str)
            })
            .collect();
        Ok(out)
    }

    fn get(&self, id: &str) -> PyResult<Option<String>> {
        match self.inner.get(id) {
            Some(r) => {
                let meta_str = r.metadata.map(|v| v.to_string());
                Ok(meta_str)
            }
            None => Ok(None),
        }
    }

    fn get_all(&self) -> PyResult<Vec<(String, Option<String>)>> {
        let mut results = Vec::new();
        for r in &self.inner.storage.records {
            let meta_str = r.metadata.as_ref().map(|v| v.to_string());
            results.push((r.id.clone(), meta_str));
        }
        Ok(results)
    }

    fn delete(&mut self, id: &str) -> PyResult<()> {
        self.inner
            .delete(id)
            .map_err(|e| pyo3::exceptions::PyRuntimeError::new_err(e.to_string()))?;
        Ok(())
    }
}

#[pymodule]
fn veclite(m: &Bound<'_, PyModule>) -> PyResult<()> {
    m.add_class::<VecLite>()?;
    Ok(())
}
