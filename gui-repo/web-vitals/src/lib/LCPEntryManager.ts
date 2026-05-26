/*
 * Copyright 2024 Google LLC
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

export class LCPEntryManager {
  _onBeforeProcessingEntry?: (entry: LargestContentfulPaint) => void;

  _processEntry(entry: LargestContentfulPaint) {
    this._onBeforeProcessingEntry?.(entry);
  }
}
