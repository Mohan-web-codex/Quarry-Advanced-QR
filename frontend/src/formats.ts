export type VCardFields = {
  fullName: string;
  phone: string;
  email: string;
  companyRole: string;
  website: string;
  linkedin: string;
};

export function escapeVCard(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function buildVCard(fields: VCardFields): string {
  const fullName = escapeVCard(fields.fullName.trim());
  const companyRole = fields.companyRole.trim();
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${fullName}`,
    `N:${fullName};;;;`,
  ];

  if (fields.phone.trim())
    lines.push(`TEL;TYPE=CELL:${escapeVCard(fields.phone.trim())}`);
  if (fields.email.trim())
    lines.push(`EMAIL;TYPE=INTERNET:${escapeVCard(fields.email.trim())}`);
  if (companyRole) lines.push(`ORG:${escapeVCard(companyRole)}`);
  if (fields.website.trim())
    lines.push(`URL:${escapeVCard(fields.website.trim())}`);
  if (fields.linkedin.trim()) {
    lines.push(`item1.URL:${escapeVCard(fields.linkedin.trim())}`);
    lines.push("item1.X-ABLabel:LinkedIn");
  }

  lines.push("END:VCARD");
  return lines.join("\r\n");
}

export function buildWhatsAppLink(
  countryCode: string,
  phone: string,
  message: string,
): string {
  const number = `${countryCode}${phone}`.replace(/\D/g, "");
  const normalizedMessage = message.trim();
  return `https://wa.me/${number}${normalizedMessage ? `?text=${encodeURIComponent(normalizedMessage)}` : ""}`;
}
