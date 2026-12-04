import assert from "node:assert/strict";
import test from "node:test";
import { buildVCard, buildWhatsAppLink } from "./formats";

test("buildVCard emits a scanner-friendly vCard 3.0 payload", () => {
  const payload = buildVCard({
    fullName: "Ada Lovelace",
    phone: "+44 20 1234 5678",
    email: "ada@example.com",
    companyRole: "Analytical Engines, Research",
    website: "https://example.com/ada",
    linkedin: "https://linkedin.com/in/ada",
  });

  assert.match(payload, /^BEGIN:VCARD\r\nVERSION:3\.0/);
  assert.match(payload, /FN:Ada Lovelace/);
  assert.match(payload, /TEL;TYPE=CELL:\+44 20 1234 5678/);
  assert.match(payload, /ORG:Analytical Engines\\, Research/);
  assert.match(payload, /item1\.X-ABLabel:LinkedIn/);
  assert.match(payload, /END:VCARD$/);
});

test("buildWhatsAppLink strips phone punctuation and encodes the message", () => {
  assert.equal(
    buildWhatsAppLink("+91", "98765 43210", "Hello Quarry!\nSee you at 4pm."),
    "https://wa.me/919876543210?text=Hello%20Quarry!%0ASee%20you%20at%204pm.",
  );
});
