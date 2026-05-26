/*
 * Copyright The OpenTelemetry Authors
 */
import * as sinon from 'sinon';
import { osDetector } from '../../../src';
import { describeBrowser } from '../../util';
import { assertEmptyResource } from '../../util/resource-assertions';

describeBrowser('osDetector() on web browser', () => {
  afterEach(() => {
    sinon.restore();
  });

  it('should return empty resource', async () => {
    const resource = osDetector.detect();
    assertEmptyResource(resource);
  });
});
