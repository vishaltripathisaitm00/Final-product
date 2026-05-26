/*
 * Copyright The OpenTelemetry Authors
 */

export interface SessionIdGenerator {
  generateSessionId(): string;
}
