/*
 * Copyright 2020 Google LLC
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

/**
 * Overrides the document's `visibilityState` property, sets the body's hidden
 * attribute (to prevent painting) and dispatches a `visibilitychange` event.
 * @return {Promise<void>}
 */
export function stubVisibilityChange(visibilityState) {
  return browser.execute((visibilityState) => {
    self.__stubVisibilityChange(visibilityState);
  }, visibilityState);
}
