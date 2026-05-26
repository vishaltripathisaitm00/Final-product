/*
 * Copyright 2020 Google LLC
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

/**
 * Returns true if the browser supports using PerformanceObserver and the
 * passed entry type.
 * @param {string} type The performance entry type.
 * @return {boolean}
 */
export function browserSupportsEntry(type) {
  return browser.execute((type) => {
    // More extensive feature detect needed for Firefox due to:
    // https://github.com/GoogleChrome/web-vitals/issues/142
    if (type === 'first-input' && !('PerformanceEventTiming' in self)) {
      return false;
    }

    if (
      type === 'event' &&
      self.PerformanceEventTiming &&
      !('interactionId' in PerformanceEventTiming.prototype)
    ) {
      return false;
    }

    return self.PerformanceObserver?.supportedEntryTypes?.includes(type);
  }, type);
}
