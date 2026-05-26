/*
 * Copyright The OpenTelemetry Authors
 */

{
  const testsContext = require.context('./', false, /test$/);
  testsContext.keys().forEach(testsContext);
}

{
  const testsContext = require.context('./window', false, /test$/);
  testsContext.keys().forEach(testsContext);
}
