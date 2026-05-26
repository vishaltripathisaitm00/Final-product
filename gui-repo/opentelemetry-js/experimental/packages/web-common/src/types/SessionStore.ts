/*
 * Copyright The OpenTelemetry Authors
 */

import type { Session } from './Session';

export interface SessionStore {
  save(session: Session): Promise<void>;
  get(): Promise<Session | null>;
}
