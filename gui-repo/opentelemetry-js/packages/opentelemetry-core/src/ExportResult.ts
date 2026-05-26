/*
 * Copyright The OpenTelemetry Authors
 */

export interface ExportResult {
  code: ExportResultCode;
  error?: Error;
}

export enum ExportResultCode {
  SUCCESS,
  FAILED,
}
