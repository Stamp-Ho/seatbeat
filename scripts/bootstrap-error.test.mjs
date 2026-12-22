import test from "node:test";
import assert from "node:assert/strict";
import { describeBootstrapError } from "./lib/bootstrap-error.mjs";

test("plain PostgREST errors retain code, details and hint", () => {
  const message = describeBootstrapError({ message: "Invalid schema", code: "PGRST106", details: "global", hint: "Expose schema" });
  for (const part of ["Invalid schema", "PGRST106", "global", "Expose schema"]) assert.ok(message.includes(part));
});
test("empty errors always produce a visible explanation", () => {
  for (const error of [{}, { message: "" }, new Error(""), null, undefined]) {
    assert.ok(describeBootstrapError(error).includes("오류 내용을 반환하지 않았습니다"));
  }
});
test("secrets are redacted and arbitrary object fields are omitted", () => {
  const result = describeBootstrapError({ message: "bad secret-value", details: "secret-value", authorization: "hidden" }, ["secret-value"]);
  assert.ok(!result.includes("secret-value"));
  assert.ok(!result.includes("hidden"));
  assert.ok(result.includes("[REDACTED]"));
});
