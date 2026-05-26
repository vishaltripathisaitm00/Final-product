/*
 * Copyright The OpenTelemetry Authors
 */

import * as child_process from 'child_process';
import * as util from 'util';

export const execAsync = util.promisify(child_process.exec);
