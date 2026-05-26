/*
 * Copyright 2023 Google LLC
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

/**
 * Returns a promise that resolves once the browser window has painted
 * the first frame.
 * @return {Promise<void>}
 */
export function firstContentfulPaint() {
  return browser.executeAsync(async (done) => {
    if (PerformanceObserver.supportedEntryTypes.includes('paint')) {
      new PerformanceObserver(() => {
        done();
      }).observe({
        type: 'paint',
        buffered: true,
      });
    } else {
      done();
    }
  });
}
