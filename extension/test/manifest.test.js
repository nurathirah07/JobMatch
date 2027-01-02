import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { API_URL, EXTENSION_ID, SITE_URL } from "../src/config.js";
import { extensionId } from "../tools/extension-id.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));

test("the manifest is version 3 and asks only for activeTab, scripting and storage", () => {
  expect(manifest.manifest_version).toBe(3);
  expect(manifest.permissions).toEqual(["activeTab", "scripting", "storage"]);
});

test("the extension has no host permissions and no content scripts", () => {
  expect(manifest.host_permissions).toBeUndefined();
  expect(manifest.optional_host_permissions).toBeUndefined();
  expect(manifest.content_scripts).toBeUndefined();
});

test("the toolbar button opens popup.html and every icon file exists", () => {
  expect(manifest.action.default_popup).toBe("popup.html");
  expect(existsSync(join(root, manifest.action.default_popup))).toBe(true);
  const icons = [...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)];
  expect(icons.length).toBeGreaterThan(0);
  for (const icon of icons) expect(existsSync(join(root, icon))).toBe(true);
});

test("the manifest key gives the extension ID in config.js", () => {
  expect(extensionId(manifest.key)).toMatch(/^[a-p]{32}$/);
  expect(extensionId(manifest.key)).toBe(EXTENSION_ID);
});

test("config.js points at the live API and site", () => {
  expect(API_URL).toBe("https://jobmatch-api-1pu7.onrender.com");
  expect(SITE_URL).toBe("https://jobmatch-dusky-tau.vercel.app");
});

test("the README names the extension ID the API must allow", () => {
  expect(readFileSync(join(root, "README.md"), "utf8")).toContain(`chrome-extension://${EXTENSION_ID}`);
});
