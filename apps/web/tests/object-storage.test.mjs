import test from "node:test";
import assert from "node:assert/strict";
import {
  putPrivateObject,
  getPrivateObject,
  deletePrivateObject,
} from "../src/lib/object-storage.ts";

const KEY = "a".repeat(64);

function configureNeonStorage() {
  process.env.AWS_ENDPOINT_URL_S3 = "https://storage.example.neon.tech";
  process.env.AWS_BUCKET_NAME = "crewvault-private";
  process.env.AWS_ACCESS_KEY_ID = "test-access-key";
  process.env.AWS_SECRET_ACCESS_KEY = "test-secret-key";
  process.env.AWS_REGION = "eu-central-1";
}

function clearNeonStorage() {
  for (const name of [
    "AWS_ENDPOINT_URL_S3", "AWS_BUCKET_NAME", "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY", "AWS_REGION",
  ]) delete process.env[name];
}

test("Neon S3-compatible storage signs path-style uploads, downloads and deletes for the configured region", async (t) => {
  configureNeonStorage();
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    if (options.method === "GET") return new Response(Buffer.from("private evidence"), { status: 200 });
    return new Response(null, { status: 200 });
  };
  t.after(() => { globalThis.fetch = originalFetch; clearNeonStorage(); });

  await putPrivateObject("evidence", KEY, Buffer.from("private evidence"), "text/plain");
  const downloaded = await getPrivateObject("evidence", KEY);
  await deletePrivateObject("evidence", KEY);

  assert.equal(downloaded.toString(), "private evidence");
  assert.equal(requests.length, 3);
  assert.match(requests[0].url, /storage\.example\.neon\.tech\/crewvault-private\/evidence\//);
  assert.equal(requests[0].options.method, "PUT");
  assert.match(requests[0].options.headers.authorization, /^AWS4-HMAC-SHA256 Credential=test-access-key\/\d{8}\/eu-central-1\/s3\/aws4_request/);
  assert.equal(requests[1].options.method, "GET");
  assert.equal(requests[2].options.method, "DELETE");
});

test("private object storage rejects unsafe object keys before network access", async (t) => {
  configureNeonStorage();
  t.after(clearNeonStorage);
  await assert.rejects(
    () => getPrivateObject("expenses", "../../outside"),
    /Invalid private object key/,
  );
});

test("private object storage fails closed when Neon storage credentials are missing", async (t) => {
  configureNeonStorage();
  delete process.env.AWS_SECRET_ACCESS_KEY;
  t.after(clearNeonStorage);
  await assert.rejects(
    () => getPrivateObject("evidence", KEY),
    /AWS_SECRET_ACCESS_KEY is not configured/,
  );
});

test("private object storage rejects non-HTTPS endpoints", async (t) => {
  configureNeonStorage();
  process.env.AWS_ENDPOINT_URL_S3 = "http://storage.example.neon.tech";
  t.after(clearNeonStorage);
  await assert.rejects(
    () => getPrivateObject("evidence", KEY),
    /clean HTTPS endpoint URL/,
  );
});

const neonReady = [
  "AWS_ENDPOINT_URL_S3", "AWS_BUCKET_NAME", "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY", "AWS_REGION",
].every((name) => Boolean(process.env[name]?.trim()));

test("Neon Object Storage private-object round trip (integration)", { skip: !neonReady }, async () => {
  const { randomBytes } = await import("node:crypto");
  const key = randomBytes(32).toString("hex");
  const payload = Buffer.from(`ZIK CREWVAULT Neon integration ${key}`);
  try {
    await putPrivateObject("evidence", key, payload, "text/plain");
    const downloaded = await getPrivateObject("evidence", key);
    assert.deepEqual(downloaded, payload);
  } finally {
    await deletePrivateObject("evidence", key);
  }
});
