/*
 * Copyright The OpenTelemetry Authors
 */

import type { ResourceDetector } from './types';

/**
 * ResourceDetectionConfig provides an interface for configuring resource auto-detection.
 */
export interface ResourceDetectionConfig {
  detectors?: Array<ResourceDetector>;
}
