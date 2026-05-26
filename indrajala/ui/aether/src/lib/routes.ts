// Rail / Palette / TopBar navigation entries — derived from the 8 Spaces so
// the navigation surface and the routing tree never drift apart.

import { spaces } from "./spaces";
import type { IconName } from "./icons";

export interface RouteDef {
  path: string;
  label: string;
  short: string;
  icon: IconName;
  hint: string;
  kbd?: string;
}

export const routes: readonly RouteDef[] = spaces.map((s) => ({
  path: s.path,
  label: s.label,
  short: s.label,
  icon: s.icon,
  hint: s.hint,
  kbd: s.kbd,
}));

export const findRoute = (pathname: string): RouteDef =>
  routes.find((r) => pathname.startsWith(r.path)) ?? routes[0]!;
