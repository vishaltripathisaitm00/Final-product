/*
 * Copyright The OpenTelemetry Authors
 */

import type { Sampler, SamplingResult } from '../../../src';
import { SamplingDecision } from '../../../src';

/** Sampler that always records but doesn't sample spans. */
export class TestRecordOnlySampler implements Sampler {
  shouldSample(): SamplingResult {
    return {
      decision: SamplingDecision.RECORD,
    };
  }

  toString(): string {
    return 'TestRecordOnlySampler';
  }
}
