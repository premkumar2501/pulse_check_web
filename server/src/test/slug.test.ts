import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidStatusSlug } from "./slug.js";

test("status slug validation enforces format, bounds, and reserved names", () => {
  assert.equal(isValidStatusSlug("acme-status"), true);
  assert.equal(isValidStatusSlug("ab"), false);
  assert.equal(isValidStatusSlug("Admin"), false);
  assert.equal(isValidStatusSlug("-start"), false);
  assert.equal(isValidStatusSlug("end-"), false);
  assert.equal(isValidStatusSlug("status"), false);
  assert.equal(isValidStatusSlug("has_underscore"), false);
});
