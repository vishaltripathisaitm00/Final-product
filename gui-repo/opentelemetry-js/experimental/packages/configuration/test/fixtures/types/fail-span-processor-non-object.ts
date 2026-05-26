/*
 * Copyright The OpenTelemetry Authors
 */

import type { ConfigurationModel } from '@opentelemetry/configuration';
const config: ConfigurationModel = {
  tracer_provider: {
    processors: [{ my_custom_processor: 42 }],
  },
};
