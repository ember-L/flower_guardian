import { describe, expect, it } from "vitest";
import {
  NAV_GROUPS,
  ROUTES,
  SIDEBAR_NAV,
  pathForRoute,
  routeKeyFromPath,
  routeTitle,
  type RouteKey,
} from "./routes";

/* Task 5 contract: the flash page lives at /devices/flash and must not be
   swallowed by the /devices/:code detail route. */

describe("deviceFlash route", () => {
  it("resolves /devices/flash to deviceFlash, not deviceDetail", () => {
    expect(routeKeyFromPath("/devices/flash")).toBe("deviceFlash");
    expect(routeKeyFromPath("/devices/flash/")).toBe("deviceFlash");
  });

  it("keeps /devices/<code> as the device detail route", () => {
    expect(routeKeyFromPath("/devices/FG-ESP32-001")).toBe("deviceDetail");
    expect(routeKeyFromPath("/devices/FG%2D1")).toBe("deviceDetail");
  });

  it("maps the deviceFlash key to /devices/flash", () => {
    const key: RouteKey = "deviceFlash";
    expect(pathForRoute(key)).toBe("/devices/flash");
    expect(pathForRoute("devices")).toBe("/devices");
  });

  it("titles the route 固件烧录 in the 传感器 group with the cpu icon", () => {
    expect(routeTitle("deviceFlash")).toBe("固件烧录");
    expect(ROUTES.deviceFlash).toEqual({
      title: "固件烧录",
      group: "传感器",
      iconName: "cpu",
    });
  });

  it("lists deviceFlash between devices and alerts", () => {
    const sensors = NAV_GROUPS.find((group) => group.label === "传感器");
    expect(sensors?.keys).toEqual(["devices", "deviceFlash", "alerts"]);
  });

  it("inserts the sidebar entry right after devices", () => {
    const keys = SIDEBAR_NAV.map((item) =>
      item.kind === "route" ? item.key : "config:" + item.group,
    );
    expect(keys.indexOf("deviceFlash")).toBe(keys.indexOf("devices") + 1);
  });
});
