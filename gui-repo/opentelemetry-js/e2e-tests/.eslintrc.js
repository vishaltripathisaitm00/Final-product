/*
 * Copyright The OpenTelemetry Authors
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

module.exports = {
  env: {
    node: true,
  },
  ...require('../eslint.base.js'),
  rules: {
    'no-console': 'off',
  },
};
