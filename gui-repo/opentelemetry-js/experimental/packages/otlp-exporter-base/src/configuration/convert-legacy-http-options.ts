/*
 * Copyright The OpenTelemetry Authors
 */

import type { OTLPExporterConfigBase } from './legacy-base-configuration';
import { wrapStaticHeadersInFunction } from './shared-configuration';
import type { HeadersFactory } from './otlp-http-configuration';

export function convertLegacyHeaders(
  config: OTLPExporterConfigBase
): HeadersFactory | undefined {
  if (typeof config.headers === 'function') {
    return config.headers;
  }
  return wrapStaticHeadersInFunction(config.headers);
}
