export type VCardFields = {
  fullName: string;
  phone: string;
  email: string;
  companyRole: string;
  jobTitle?: string;
  address?: string;
  bio?: string;
  website: string;
  linkedin: string;
  instagram?: string;
  xHandle?: string;
};

export function escapeVCard(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function normalizeHttpUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function buildVCard(fields: VCardFields): string {
  const rawName = fields.fullName.trim();
  const parts = rawName.split(/\s+/).filter(Boolean);
  const firstName = parts[0] || "";
  const lastName = parts.slice(1).join(" ");
  const fullName = escapeVCard(rawName);
  const companyRole = fields.companyRole.trim();
  const jobTitle = (fields.jobTitle || "").trim();
  const address = (fields.address || "").trim();
  const bio = (fields.bio || "").trim();
  const ig = (fields.instagram || "").trim().replace(/^@/, "");
  const xHandle = (fields.xHandle || "").trim().replace(/^@/, "");

  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${fullName}`,
    lastName
      ? `N:${escapeVCard(lastName)};${escapeVCard(firstName)};;;`
      : `N:${fullName};;;;`,
  ];

  if (companyRole) lines.push(`ORG:${escapeVCard(companyRole)}`);
  if (jobTitle) lines.push(`TITLE:${escapeVCard(jobTitle)}`);
  if (fields.phone.trim())
    lines.push(`TEL;TYPE=CELL:${escapeVCard(fields.phone.trim())}`);
  if (fields.email.trim())
    lines.push(`EMAIL;TYPE=INTERNET:${escapeVCard(fields.email.trim())}`);
  if (fields.website.trim())
    lines.push(`URL:${escapeVCard(normalizeHttpUrl(fields.website))}`);
  if (address) lines.push(`ADR;TYPE=WORK:;;${escapeVCard(address)};;;;`);
  if (bio) lines.push(`NOTE:${escapeVCard(bio)}`);
  if (fields.linkedin.trim()) {
    lines.push(`item1.URL:${escapeVCard(normalizeHttpUrl(fields.linkedin))}`);
    lines.push("item1.X-ABLabel:LinkedIn");
  }
  if (ig) {
    lines.push(`URL;TYPE=Instagram:https://instagram.com/${escapeVCard(ig)}`);
  }
  if (xHandle) {
    lines.push(`URL;TYPE=X:https://x.com/${escapeVCard(xHandle)}`);
  }

  lines.push("END:VCARD");
  return lines.join("\r\n");
}

export function parseVCardText(raw: string): VCardFields {
  const unescape = (s: string) =>
    s.replace(/\\n/g, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
  const lines = raw.split(/\r?\n/);
  const get = (prefix: string) => {
    const found = lines.find((line) => line.toUpperCase().startsWith(prefix.toUpperCase()));
    if (!found) return "";
    const idx = found.indexOf(":");
    return idx >= 0 ? unescape(found.slice(idx + 1).trim()) : "";
  };
  return {
    fullName: get("FN:"),
    companyRole: get("ORG:"),
    jobTitle: get("TITLE:"),
    phone: get("TEL"),
    email: get("EMAIL"),
    website: get("URL:"),
    address: get("ADR").replace(/^;+/, "").replace(/;+$/, ""),
    bio: get("NOTE:"),
    linkedin: get("item1.URL:"),
    instagram: get("URL;TYPE=Instagram:").replace("https://instagram.com/", ""),
    xHandle: get("URL;TYPE=X:").replace("https://x.com/", ""),
  };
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
