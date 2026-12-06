// @ts-ignore
import test from "node:test";
// @ts-ignore
import assert from "node:assert/strict";
// @ts-ignore
import { readFileSync } from "node:fs";

test("Android WebSocket notifications wait for and use the configured high-importance channel", () => {
  const service = readFileSync(new URL("../src/services/notificationService.ts", import.meta.url), "utf8");
  assert.match(service, /setNotificationChannelAsync\('default', \{[^}]*importance: Notifications\.AndroidImportance\.HIGH/);
  const trigger = service.slice(service.indexOf("triggerNotification ="));
  assert.match(trigger, /await this\.init\(\)[\s\S]*?scheduleNotificationAsync\(/);
  assert.match(trigger, /trigger: useAndroidChannel \? \{ channelId: 'default' \} : null/);
});
