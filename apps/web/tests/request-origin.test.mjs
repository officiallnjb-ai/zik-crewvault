import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedRequestOrigin } from "../src/lib/request-origin.ts";

const APP = "https://zik-crewvault.onrender.com";

test("allows the configured Render production origin", () => {
  assert.equal(isAllowedRequestOrigin(APP, APP), true);
});

test("allows same origin regardless of reverse-proxy host headers", () => {
  // Host headers are intentionally not part of this origin decision.
  assert.equal(isAllowedRequestOrigin(APP, APP), true);
});

test("rejects a different website origin", () => {
  assert.equal(
    isAllowedRequestOrigin("https://attacker.example", APP),
    false
  );
});

test("rejects missing or null browser origins", () => {
  assert.equal(isAllowedRequestOrigin(null, APP), false);
  assert.equal(isAllowedRequestOrigin("null", APP), false);
  assert.equal(isAllowedRequestOrigin("", APP), false);
});

test("fails closed when APP_ORIGIN is missing or malformed", () => {
  assert.equal(isAllowedRequestOrigin(APP, undefined), false);
  assert.equal(isAllowedRequestOrigin(APP, ""), false);
  assert.equal(isAllowedRequestOrigin(APP, "not-a-url"), false);
});

test("rejects credentials embedded in configured or request origins", () => {
  assert.equal(
    isAllowedRequestOrigin(APP, "https://user:pass@zik-crewvault.onrender.com"),
    false
  );
  assert.equal(
    isAllowedRequestOrigin("https://user:pass@zik-crewvault.onrender.com", APP),
    false
  );
});

test("rejects different schemes and ports", () => {
  assert.equal(
    isAllowedRequestOrigin("http://zik-crewvault.onrender.com", APP),
    false
  );
  assert.equal(
    isAllowedRequestOrigin("https://zik-crewvault.onrender.com:8443", APP),
    false
  );
});
