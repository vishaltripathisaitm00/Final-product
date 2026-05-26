/*
 * Copyright The OpenTelemetry Authors
 */

export interface JaegerPropagatorConfig {
  customTraceHeader?: string;
  customBaggageHeaderPrefix?: string;
}
