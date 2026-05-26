use std::sync::Arc;

use tokio::sync::OwnedSemaphorePermit as OwnedSemaphoreBasePermit;
use tokio::sync::Semaphore as SemaphoreBase;
use tokio::sync::SemaphorePermit as SemaphoreBasePermit;


pub struct SemaphorePermit<'a> {
    _permit: SemaphoreBasePermit<'a>,
}


pub struct OwnedSemaphorePermit {
    _permit: OwnedSemaphoreBasePermit,
}


#[derive(Debug)]
pub struct NoPermits;


/// A semaphore differs from a mutex in that it can allow more than one concurrent caller to access the shared resource at a time.
#[repr(transparent)]
pub struct Semaphore {
    inner: SemaphoreBase,
}


#[repr(transparent)]
pub struct OwnedSemaphore {
    inner: Arc<SemaphoreBase>,
}

impl Semaphore {

    ///
    /// This is typically used to create a static semaphore:
    /// ```
    /// use hydra::Semaphore;
    ///

    /// ```
    pub const fn new(permits: usize) -> Self {
        Self {
            inner: SemaphoreBase::const_new(permits),
        }
    }


    #[must_use]
    pub async fn acquire(&self) -> SemaphorePermit<'_> {
        let permit = self.inner.acquire().await.unwrap();

        SemaphorePermit { _permit: permit }
    }


    #[must_use]
    pub async fn acquire_many(&self, count: u32) -> SemaphorePermit<'_> {
        let permit = self.inner.acquire_many(count).await.unwrap();

        SemaphorePermit { _permit: permit }
    }


    pub fn try_acquire(&self) -> Result<SemaphorePermit<'_>, NoPermits> {
        let permit = self.inner.try_acquire().map_err(|_| NoPermits)?;

        Ok(SemaphorePermit { _permit: permit })
    }
}

impl OwnedSemaphore {

    ///
    /// This can be used to create a owned semaphore that lives in a state:
    /// ```
    /// use hydra::OwnedSemaphore;
    ///
    /// struct MyServer {

    /// }
    ///
    /// impl MyServer {
    ///     pub fn new() -> Self {
    ///         Self {

    ///         }
    ///     }
    /// }
    /// ```
    pub fn new(permits: usize) -> Self {
        Self {
            inner: Arc::new(SemaphoreBase::new(permits)),
        }
    }


    #[must_use]
    pub async fn acquire(&self) -> SemaphorePermit<'_> {
        let permit = self.inner.acquire().await.unwrap();

        SemaphorePermit { _permit: permit }
    }


    #[must_use]
    pub async fn acquire_owned(&self) -> OwnedSemaphorePermit {
        let permit = self.inner.clone().acquire_owned().await.unwrap();

        OwnedSemaphorePermit { _permit: permit }
    }


    #[must_use]
    pub async fn acquire_many(&self, count: u32) -> SemaphorePermit<'_> {
        let permit = self.inner.acquire_many(count).await.unwrap();

        SemaphorePermit { _permit: permit }
    }


    #[must_use]
    pub async fn acquire_many_owned(&self, count: u32) -> OwnedSemaphorePermit {
        let permit = self.inner.clone().acquire_many_owned(count).await.unwrap();

        OwnedSemaphorePermit { _permit: permit }
    }


    pub fn try_acquire(&self) -> Result<SemaphorePermit<'_>, NoPermits> {
        let permit = self.inner.try_acquire().map_err(|_| NoPermits)?;

        Ok(SemaphorePermit { _permit: permit })
    }


    pub fn try_acquire_owned(&self) -> Result<OwnedSemaphorePermit, NoPermits> {
        let permit = self
            .inner
            .clone()
            .try_acquire_owned()
            .map_err(|_| NoPermits)?;

        Ok(OwnedSemaphorePermit { _permit: permit })
    }
}
