/*
 * Copyright The OpenTelemetry Authors
 */

import type { SessionObserver } from './SessionObserver';

export interface SessionPublisher {
  addObserver(observer: SessionObserver): void;
}
