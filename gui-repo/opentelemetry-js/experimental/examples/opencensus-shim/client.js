/*
 * Copyright The OpenTelemetry Authors
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */
'use strict';

const setup = require('./setup');

const provider = setup('opencensus-shim-example-client');

const http = require('http');

makeRequest();

async function makeRequest() {
  const data = await new Promise((resolve, reject) => {
    http
      .get(
        {
          host: 'localhost',
          port: 3000,
          path: '/',
        },
        resp => {
          let data = '';

          resp.on('data', chunk => {
            data += chunk;
          });

          resp.on('end', async () => {
            resolve(JSON.parse(data));
          });
        }
      )
      .on('error', err => {
        reject(err);
      });
  });
  console.log('Got data from server: ', data);

  await provider.shutdown();
}
