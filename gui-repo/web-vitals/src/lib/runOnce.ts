/*
 * Copyright 2022 Google LLC
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

export const runOnce = (cb: () => void) => {
  let called = false;
  return () => {
    if (!called) {
      cb();
      called = true;
    }
  };
};
