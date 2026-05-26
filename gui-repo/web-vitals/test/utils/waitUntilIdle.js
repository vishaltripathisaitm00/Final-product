/*
 * Copyright 2025 Google LLC
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

/**
 * Returns a promise that resolves once the browser has run a rIC
 * (or a setTimeout for non-supporting browsers).
 * @return {Promise<void>}
 */
export function waitUntilIdle() {
  return browser.executeAsync((done) => {
    if ('requestIdleCallback' in self) {
      requestIdleCallback(() => {
        done();
      });
    } else {
      setTimeout(() => {
        done();
      });
    }
  });
}
