/*
 * Copyright The OpenTelemetry Authors
 */

export interface SessionProvider {
  getSessionId(): string | null;
}
