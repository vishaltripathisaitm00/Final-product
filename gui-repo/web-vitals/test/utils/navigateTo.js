/*
 * Copyright 2023 Google LLC
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

import {domReadyState} from './domReadyState.js';

/**
 * Returns a promise that resolves once the browser has navigated to the
 * passed URL path, optionally waiting until a specific DOM ready state.
 * @return {Promise<void>}
 */
export async function navigateTo(urlPath, opts) {
  await browser.url(urlPath);

  // In Firefox and Safari, if the global PageLoadStrategy is set to "none",
  // then it's possible that `browser.url()` will return before the navigation
  // has started and the old page will still be around, so we have to
  // manually wait until the URL matches the passed URL. Note that this can
  // still fail if the prior test navigated to a page with the same URL.
  if (browser.capabilities.browserName !== 'chrome') {
    await browser.waitUntil(
      async () => {
        // Get the URL from the browser and webdriver to ensure the page has
        // actually started to load.
        const url = await browser.execute(() => location.href);

        return url.endsWith(urlPath);
      },
      {interval: 50},
    );
  }

  if (opts?.readyState) {
    await domReadyState(opts.readyState);
  }
}
