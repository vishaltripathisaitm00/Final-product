/*
 * Copyright The OpenTelemetry Authors
 */

import type { HeadersFactory } from '../configuration/otlp-http-configuration';

export interface HttpRequestParameters {
  url: string;
  headers: HeadersFactory;
  compression: 'gzip' | 'none';
  userAgent?: string;
}
