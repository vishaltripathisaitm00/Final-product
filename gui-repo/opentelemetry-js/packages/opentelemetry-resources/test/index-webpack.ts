/*
 * Copyright The OpenTelemetry Authors
 */

{
  const testsContext = require.context('./', false, /test$/);
  testsContext.keys().forEach(testsContext);
}

{
  const testsContext = require.context('./detectors/browser', false, /test$/);
  testsContext.keys().forEach(testsContext);
}
