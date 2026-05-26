/*
 * Copyright 2025 Google LLC
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

import assert from 'assert';

/**
 * Returns if two numbers are within a maxDelta of each other
 * @return Bool
 */
export function assertIsCloseTo(actual, expected, maxDelta) {
  return assert.ok(Math.abs(actual - expected) <= maxDelta);
}
