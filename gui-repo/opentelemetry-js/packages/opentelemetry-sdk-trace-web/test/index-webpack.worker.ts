/*
 * Copyright The OpenTelemetry Authors
 */

const testsContext = require.context('./', false, /test$/);
testsContext.keys().forEach(testsContext);
