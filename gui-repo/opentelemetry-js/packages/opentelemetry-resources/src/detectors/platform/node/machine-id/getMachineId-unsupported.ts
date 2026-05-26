/*
 * Copyright The OpenTelemetry Authors
 */

import { diag } from '@opentelemetry/api';

export async function getMachineId(): Promise<string | undefined> {
  diag.debug('could not read machine-id: unsupported platform');
  return undefined;
}
