/*
 * Copyright The OpenTelemetry Authors
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */
'use strict';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

exports.sleep = sleep;
