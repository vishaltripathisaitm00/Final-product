/*
 * Copyright The OpenTelemetry Authors
 */

import type { Session } from './Session';

export interface SessionObserver {
  onSessionStarted(newSession: Session, previousSession?: Session): void;
  onSessionEnded(session: Session): void;
}
