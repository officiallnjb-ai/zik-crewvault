import { createHmac, createHash } from "node:crypto";

type StorageArea = "evidence" | "expenses";

const EMPTY_SHA256 = createHash("sha256").update("").digest("hex");

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

function signingKey(secret: string, date: string, region: string): Buffer {
  const dateKey = hmac(`AWS4${secret}`, date);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, "s3");
  return hmac(serviceKey, "aws4_request");
}

function objectUrl(area: StorageArea, key: string) {
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error("Invalid private object key.");

  const endpointValue = requiredEnv("AWS_ENDPOINT_URL_S3");
  const bucket = requiredEnv("AWS_BUCKET_NAME");
  const endpoint = new URL(endpointValue);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error("AWS_ENDPOINT_URL_S3 must be a clean HTTPS endpoint URL.");
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) || bucket.includes("..")) {
    throw new Error("AWS_BUCKET_NAME is invalid.");
  }

  // Neon Object Storage uses S3-compatible path-style addressing.
  const basePath = endpoint.pathname.replace(/\/+$/, "");
  const objectPath = `${basePath}/${encodeURIComponent(bucket)}/${area}/${key}`;
  endpoint.pathname = objectPath;
  return { url: endpoint, objectPath };
}

async function signedRequest(
  method: "GET" | "PUT" | "DELETE",
  area: StorageArea,
  key: string,
  body?: Buffer,
  contentType?: string,
): Promise<Response> {
  const accessKey = requiredEnv("AWS_ACCESS_KEY_ID");
  const secretKey = requiredEnv("AWS_SECRET_ACCESS_KEY");
  const region = requiredEnv("AWS_REGION");
  if (!/^[a-z0-9-]+$/.test(region)) throw new Error("AWS_REGION is invalid.");

  const { url, objectPath } = objectUrl(area, key);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = body ? createHash("sha256").update(body).digest("hex") : EMPTY_SHA256;
  const headers: Record<string, string> = {
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) headers["content-type"] = contentType;

  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((name) => `${name}:${headers[name].trim()}\n`).join("");
  const signedHeaders = names.join(";");
  const canonicalRequest = [method, objectPath, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const signature = createHmac("sha256", signingKey(secretKey, dateStamp, region))
    .update(stringToSign, "utf8").digest("hex");
  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return fetch(url, {
    method,
    headers: {
      ...(contentType ? { "content-type": contentType } : {}),
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      authorization,
    },
    ...(body ? { body: new Uint8Array(body) } : {}),
    cache: "no-store",
  });
}

export async function putPrivateObject(
  area: StorageArea, key: string, bytes: Buffer, contentType: string,
): Promise<void> {
  const response = await signedRequest("PUT", area, key, bytes, contentType);
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Private file upload failed (${response.status}): ${detail}`);
  }
}

export async function getPrivateObject(area: StorageArea, key: string): Promise<Buffer | null> {
  const response = await signedRequest("GET", area, key);
  if (response.status === 404) return null;
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Private file download failed (${response.status}): ${detail}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

export async function deletePrivateObject(area: StorageArea, key: string): Promise<void> {
  const response = await signedRequest("DELETE", area, key);
  if (!response.ok && response.status !== 404) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Private file cleanup failed (${response.status}): ${detail}`);
  }
}
