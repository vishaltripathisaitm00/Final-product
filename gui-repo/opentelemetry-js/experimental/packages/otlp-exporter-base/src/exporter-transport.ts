/*
 * Copyright The OpenTelemetry Authors
 */

import type { ExportResponse } from './export-response';

export interface IExporterTransport {
  send(data: Uint8Array, timeoutMillis: number): Promise<ExportResponse>;
  shutdown(): void;
}
