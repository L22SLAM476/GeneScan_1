import test from "node:test";
import assert from "node:assert/strict";
import {
  formatGatewayError,
  resolveMobileGatewayUrl,
  resolveWebGatewayUrl,
} from "./index.js";

test("mobile gateway uses the Metro host for physical devices", () => {
  assert.equal(
    resolveMobileGatewayUrl(
      "http://localhost:8787",
      "http://192.168.1.25:8081/index.bundle",
      "android",
    ),
    "http://192.168.1.25:8787/",
  );
});

test("Android emulator gateway falls back to 10.0.2.2", () => {
  assert.equal(
    resolveMobileGatewayUrl("http://127.0.0.1:8787", null, "android"),
    "http://10.0.2.2:8787/",
  );
});

test("explicit gateway URLs are preserved", () => {
  assert.equal(
    resolveMobileGatewayUrl(
      "https://gateway.example.test",
      "http://192.168.1.25:8081/index.bundle",
      "android",
    ),
    "https://gateway.example.test",
  );
});

test("web gateway matches the active browser host for local URLs", () => {
  assert.equal(
    resolveWebGatewayUrl("http://localhost:8787", "http://10.50.46.70:5173"),
    "http://10.50.46.70:8787/",
  );
  assert.equal(
    resolveWebGatewayUrl("http://localhost:8787", "http://127.0.0.1:5173"),
    "http://127.0.0.1:8787/",
  );
  assert.equal(
    resolveWebGatewayUrl(
      "https://gateway.example.test",
      "http://10.50.46.70:5173",
    ),
    "https://gateway.example.test",
  );
});

test("formatGatewayError normalizes web and mobile network failures", () => {
  const expected =
    "Cannot reach the GeneScan gateway. Start it with npm run gateway and set EXPO_PUBLIC_GATEWAY_URL to a reachable gateway address.";
  assert.equal(formatGatewayError(new TypeError("Failed to fetch")), expected);
  assert.equal(
    formatGatewayError(new TypeError("Network request failed")),
    expected,
  );
  assert.equal(formatGatewayError(new Error("Invalid login")), "Invalid login");
});
