import assert from "node:assert/strict";
import test from "node:test";
import { buildVCard, buildWhatsAppLink, parseVCardText } from "./formats";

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

test("parseVCardText parses visiting card fields including title, bio, and socials", () => {
  const payload = buildVCard({
    fullName: "Aisha Khan",
    phone: "+91 98000 00000",
    email: "aisha@example.com",
    companyRole: "Cafe Luna",
    jobTitle: "Design Lead",
    address: "Indiranagar, Bengaluru",
    bio: "Brand and print systems.",
    website: "https://example.com",
    linkedin: "https://linkedin.com/in/aisha",
    instagram: "@cafeluna",
    xHandle: "@aisha_k",
  });
  const parsed = parseVCardText(payload);
  assert.equal(parsed.fullName, "Aisha Khan");
  assert.equal(parsed.jobTitle, "Design Lead");
  assert.equal(parsed.instagram, "cafeluna");
  assert.equal(parsed.xHandle, "aisha_k");
});

test("buildWhatsAppLink strips phone punctuation and encodes the message", () => {
  assert.equal(
    buildWhatsAppLink("+91", "98765 43210", "Hello Quarry!\nSee you at 4pm."),
    "https://wa.me/919876543210?text=Hello%20Quarry!%0ASee%20you%20at%204pm.",
  );
});
