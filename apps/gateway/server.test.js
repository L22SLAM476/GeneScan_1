import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import WebSocket, { WebSocketServer } from "ws";
import { createGateway, expandLocalDevOrigins } from "./server.js";

const allowedOrigin = "https://app.example.test";
const publishableKey = "server-publishable-key";

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(server.address().port);
    });
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

async function createTestServers() {
  const upstreamHttp = http.createServer();
  const upstreamWs = new WebSocketServer({ server: upstreamHttp });
  const upstreamPort = await listen(upstreamHttp);
  const gateway = createGateway({
    upstream: `http://127.0.0.1:${upstreamPort}`,
    key: publishableKey,
    origin: allowedOrigin,
  });
  const gatewayPort = await listen(gateway);
  return {
    gateway,
    gatewayPort,
    upstreamHttp,
    upstreamWs,
    async close() {
      for (const client of upstreamWs.clients) client.terminate();
      await close(gateway);
      await close(upstreamHttp);
    },
  };
}

function responseStatus(url, origin) {
  return new Promise((resolve, reject) => {
    const client = new WebSocket(url, { headers: { Origin: origin } });
    let settled = false;
    client.once("unexpected-response", (_request, response) => {
      settled = true;
      response.resume();
      resolve(response.statusCode);
    });
    client.once("open", () => {
      client.close();
      settled = true;
      reject(new Error("Expected the WebSocket request to be rejected."));
    });
    client.once("error", (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

test("Realtime proxy accepts an allowed origin and forwards with the server key", async () => {
  const servers = await createTestServers();
  let upstreamQuery;
  servers.upstreamWs.on("connection", (socket, request) => {
    upstreamQuery = new URL(request.url, "http://upstream").searchParams;
    socket.on("message", (message) => socket.send(`echo:${message}`));
  });

  const client = new WebSocket(
    `ws://127.0.0.1:${servers.gatewayPort}/realtime/v1/websocket?apikey=client-key&vsn=1.0.0`,
    { headers: { Origin: allowedOrigin } },
  );
  try {
    await new Promise((resolve, reject) => {
      client.once("open", resolve);
      client.once("error", reject);
    });
    assert.equal(upstreamQuery.get("apikey"), publishableKey);
    assert.equal(upstreamQuery.getAll("apikey").length, 1);
    assert.equal(upstreamQuery.get("vsn"), "1.0.0");

    const echoed = new Promise((resolve, reject) => {
      client.once("message", (message) => resolve(message.toString()));
      client.once("error", reject);
    });
    client.send("hello");
    assert.equal(await echoed, "echo:hello");
  } finally {
    client.terminate();
    await servers.close();
  }
});

test("Realtime proxy rejects origins outside the configured allowlist", async () => {
  const servers = await createTestServers();
  try {
    const status = await responseStatus(
      `ws://127.0.0.1:${servers.gatewayPort}/realtime/v1/websocket`,
      "https://untrusted.example.test",
    );
    assert.equal(status, 403);
  } finally {
    await servers.close();
  }
});

test("HTTP CORS reflects only an allowlisted configured origin", async () => {
  const servers = await createTestServers();
  try {
    const allowed = await fetch(
      `http://127.0.0.1:${servers.gatewayPort}/auth/v1/user`,
      { method: "OPTIONS", headers: { Origin: allowedOrigin } },
    );
    assert.equal(allowed.status, 204);
    assert.equal(
      allowed.headers.get("access-control-allow-origin"),
      allowedOrigin,
    );

    const rejected = await fetch(
      `http://127.0.0.1:${servers.gatewayPort}/auth/v1/user`,
      {
        method: "OPTIONS",
        headers: { Origin: "https://untrusted.example.test" },
      },
    );
    assert.equal(rejected.status, 403);
    assert.equal(rejected.headers.get("access-control-allow-origin"), null);
  } finally {
    await servers.close();
  }
});

test("Realtime proxy only accepts the exact websocket path", async () => {
  const servers = await createTestServers();
  try {
    const status = await responseStatus(
      `ws://127.0.0.1:${servers.gatewayPort}/realtime/v1/other`,
      allowedOrigin,
    );
    assert.equal(status, 404);
  } finally {
    await servers.close();
  }
});

test("expandLocalDevOrigins adds active LAN IP origins only for local dev configs", () => {
  const interfaces = {
    WiFi: [{ family: "IPv4", internal: false, address: "192.168.1.5" }],
  };
  const localExpanded = expandLocalDevOrigins(
    "http://localhost:5173,http://localhost:8081",
    8787,
    interfaces,
  ).split(",");
  assert.ok(localExpanded.includes("http://192.168.1.5:5173"));
  assert.ok(localExpanded.includes("http://192.168.1.5:8787"));
  assert.ok(localExpanded.includes("http://127.0.0.1:5173"));
  assert.equal(
    expandLocalDevOrigins("https://app.example.test", 8787, interfaces),
    "https://app.example.test",
  );
});
