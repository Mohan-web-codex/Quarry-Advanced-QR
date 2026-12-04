import assert from "node:assert/strict";
import test from "node:test";
import { buildUpiPayload, parseUpiPayload } from "./upi.js";

test("rebuilds a valid UPI payload with locked amount and note", () => {
  const parsed = parseUpiPayload("upi://pay?pa=merchant@bank&pn=Quarry%20Shop");
  const rebuilt = buildUpiPayload(parsed, "250.50", "Order 42");
  assert.equal(rebuilt, "upi://pay?pa=merchant%40bank&pn=Quarry+Shop&tn=Order+42&am=250.50&cu=INR");
});

test("rejects unsafe or unsupported UPI schemes", () => {
  assert.throws(() => parseUpiPayload("https://example.com/pay?pa=merchant@bank"), /Only upi/);
  assert.throws(() => parseUpiPayload("upi://pay?pa=merchant@bank&foo=bar"), /Unsupported UPI field/);
});
