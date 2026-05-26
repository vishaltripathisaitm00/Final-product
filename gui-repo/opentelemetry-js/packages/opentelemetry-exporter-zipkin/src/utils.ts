/*
 * Copyright The OpenTelemetry Authors
 */
import type { GetHeaders } from './types';

export function prepareGetHeaders(
  getExportRequestHeaders: GetHeaders
): () => Record<string, string> | undefined {
  return function () {
    return getExportRequestHeaders();
  };
}
