/*
 * Copyright The OpenTelemetry Authors
 */

export type UserAgentData = {
  brands: { brand: string; version: string }[];
  platform: string;
  mobile: boolean;
};
