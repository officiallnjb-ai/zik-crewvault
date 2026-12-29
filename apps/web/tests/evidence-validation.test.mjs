import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_EVIDENCE_FILE_SIZE,
  hasValidEvidenceSignature,
  sanitizeEvidenceFilename,
} from "../src/lib/evidence-validation.ts";

test("evidence upload limit is 10 MB", () => {
  assert.equal(MAX_EVIDENCE_FILE_SIZE, 10 * 1024 * 1024);
});

test("accepts matching PDF and PNG signatures", () => {
  assert.equal(hasValidEvidenceSignature("application/pdf", Buffer.from("%PDF-1.7")), true);
  assert.equal(hasValidEvidenceSignature("image/png", Buffer.from([137,80,78,71,13,10,26,10])), true);
});

test("rejects mismatched or unsupported evidence signatures", () => {
  assert.equal(hasValidEvidenceSignature("application/pdf", Buffer.from("not a pdf")), false);
  assert.equal(hasValidEvidenceSignature("image/svg+xml", Buffer.from("<svg/>")), false);
  assert.equal(hasValidEvidenceSignature("text/plain", Buffer.from([65,0,66])), false);
});

test("sanitizes uploaded filenames without allowing path components", () => {
  assert.equal(sanitizeEvidenceFilename("../../receipt.pdf").includes("/"), false);
  assert.equal(sanitizeEvidenceFilename("receipt.pdf"), "receipt.pdf");
});
