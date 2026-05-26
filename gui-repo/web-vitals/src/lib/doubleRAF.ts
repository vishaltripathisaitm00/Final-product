/*
 * Copyright 2022 Google LLC
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

export const doubleRAF = (cb: () => unknown) => {
  requestAnimationFrame(() => requestAnimationFrame(cb));
};
