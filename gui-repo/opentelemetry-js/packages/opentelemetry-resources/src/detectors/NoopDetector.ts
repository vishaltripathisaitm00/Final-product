/*
 * Copyright The OpenTelemetry Authors
 */

import type { DetectedResource, ResourceDetector } from '../types';

export class NoopDetector implements ResourceDetector {
  detect(): DetectedResource {
    return {
      attributes: {},
    };
  }
}

export const noopDetector = new NoopDetector();
