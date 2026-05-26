/*
 * Copyright 2025 Google LLC
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

/**
 * Returns a promise that resolves once the web-vitals library has been
 * loaded via the `__testImport()` function.
 * @return {Promise<void>}
 */
export function webVitalsLoaded() {
  return browser.waitUntil(async () => {
    const isLoaded = await browser.execute(() => self.__isWebVitalsLoaded);
    return isLoaded === true;
  });
}
