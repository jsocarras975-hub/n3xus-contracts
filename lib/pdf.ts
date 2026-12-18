import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { agreementParagraphs, type AgreementData } from "./contract";

const NAVY = rgb(0.04, 0.09, 0.18);
const ACCENT = rgb(0.05, 0.55, 0.75);
const INK = rgb(0.12, 0.12, 0.14);
const MUTED = rgb(0.4, 0.42, 0.46);

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function header(page: PDFPage, font: PDFFont, bold: PDFFont) {
  const { width, height } = page.getSize();
  page.drawRectangle({ x: 0, y: height - 64, width, height: 64, color: NAVY });
  page.drawText("N3xUs Contracts", { x: 48, y: height - 42, size: 18, font: bold, color: rgb(1, 1, 1) });
  page.drawText("Services Agreement", { x: 48, y: height - 58, size: 10, font, color: ACCENT });
}

/** Render the built-in agreement as a clean, unsigned PDF. */
export interface BuiltAgreement {
  bytes: Uint8Array;
  /** Y coordinate of the signature lines on the last page, for stamping. */
  signatureLineY: number;
}

export async function buildAgreementPdf(data: AgreementData): Promise<BuiltAgreement> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([612, 792]);
  header(page, font, bold);
  let y = 792 - 104;
  const margin = 48;
  const maxWidth = 612 - margin * 2;

  for (const paragraph of agreementParagraphs(data)) {
    for (const line of wrap(paragraph, font, 10.5, maxWidth)) {
      if (y < 150) {
        page = doc.addPage([612, 792]);
        header(page, font, bold);
        y = 792 - 104;
      }
      page.drawText(line, { x: margin, y, size: 10.5, font, color: INK });
      y -= 15;
    }
    y -= 8;
  }

  if (y < 190) {
    page = doc.addPage([612, 792]);
    header(page, font, bold);
    y = 792 - 104;
  }
  y -= 12;
  page.drawText("Client signature", { x: margin, y, size: 10, font: bold, color: MUTED });
  page.drawText("Initials", { x: 360, y, size: 10, font: bold, color: MUTED });
  page.drawText("Date", { x: 460, y, size: 10, font: bold, color: MUTED });
  y -= 52;
  page.drawLine({ start: { x: margin, y }, end: { x: 320, y }, thickness: 1, color: MUTED });
  page.drawLine({ start: { x: 360, y }, end: { x: 430, y }, thickness: 1, color: MUTED });
  page.drawLine({ start: { x: 460, y }, end: { x: 564, y }, thickness: 1, color: MUTED });

  doc.setTitle(`N3xUs Services Agreement - ${data.projectName}`);
  doc.setAuthor("N3xUs Konc3pt'z");
  return { bytes: await doc.save(), signatureLineY: y };
}

export interface StampInput {
  signaturePngDataUrl: string;
  signerName: string;
  initials: string;
  date: string;
  audit: {
    envelopeId: string;
    signerEmail: string;
    signedAtIso: string;
    ipAddress: string | null;
    userAgent: string | null;
    consentTextVersion: string;
    originalSha256: string;
  };
}

/**
 * Stamp the signature/initials/date onto the last page of the agreement
 * and append an audit certificate page. Returns the final PDF bytes;
 * the caller hashes them for the final-document record.
 */
export async function stampSignedPdf(
  originalBytes: Uint8Array,
  signatureLineY: number,
  input: StampInput,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(originalBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();
  const page = pages[pages.length - 1];

  const base64 = input.signaturePngDataUrl.replace(/^data:image\/png;base64,/, "");
  const signatureImage = await doc.embedPng(Buffer.from(base64, "base64"));
  const sigWidth = 230;
  const sigHeight = Math.min(48, (signatureImage.height / signatureImage.width) * sigWidth);
  const lineY = signatureLineY;
  page.drawImage(signatureImage, { x: 52, y: lineY + 4, width: sigWidth, height: sigHeight });
  page.drawText(input.initials, { x: 366, y: lineY + 10, size: 14, font: bold, color: INK });
  page.drawText(input.date, { x: 464, y: lineY + 10, size: 11, font, color: INK });
  page.drawText(`Signed by ${input.signerName}`, {
    x: 48,
    y: lineY - 18,
    size: 9,
    font,
    color: MUTED,
  });

  appendAuditPage(doc, font, bold, input);
  return doc.save();
}

/** Append the signing audit certificate page shared by both flows. */
function appendAuditPage(
  doc: PDFDocument,
  font: PDFFont,
  bold: PDFFont,
  input: StampInput,
) {
  const auditPage = doc.addPage([612, 792]);
  header(auditPage, font, bold);
  let y = 792 - 120;
  auditPage.drawText("Signing Audit Certificate", { x: 48, y, size: 16, font: bold, color: INK });
  y -= 34;
  const rows: [string, string][] = [
    ["Envelope ID", input.audit.envelopeId],
    ["Signer", input.signerName],
    ["Signer email", input.audit.signerEmail],
    ["Signed at (UTC)", input.audit.signedAtIso],
    ["IP address", input.audit.ipAddress ?? "not captured"],
    ["Device / browser", input.audit.userAgent ?? "not captured"],
    ["Consent text version", input.audit.consentTextVersion],
    ["Original document SHA-256", input.audit.originalSha256],
  ];
  for (const [label, value] of rows) {
    auditPage.drawText(label, { x: 48, y, size: 10, font: bold, color: MUTED });
    y -= 15;
    for (const line of wrap(value, font, 10, 516)) {
      auditPage.drawText(line, { x: 48, y, size: 10, font, color: INK });
      y -= 14;
    }
    y -= 8;
  }
  y -= 8;
  for (const line of wrap(
    "This certificate records the electronic signing event for the attached agreement. The original document hash above identifies the exact document presented to the signer. The final signed file hash is recorded in the N3xUs Contracts audit trail and in the completion email.",
    font,
    9.5,
    516,
  )) {
    auditPage.drawText(line, { x: 48, y, size: 9.5, font, color: MUTED });
    y -= 14;
  }
}

/** Page count of an uploaded PDF; throws if pdf-lib cannot parse it. */
export async function pdfPageCount(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPageCount();
}

export type PlacementPreset = "bottom-left" | "bottom-right" | "top-right";

export interface FieldPlacement {
  type: "signature" | "initials" | "date";
  label: string;
  page: number;
  /** Normalized 0..1, origin top-left, y grows downward. */
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Field placement v1 for uploaded PDFs: fixed presets instead of visual
 * drag-and-drop. The signature box sits in the named corner of the chosen
 * page; initials and date sit beside it on the same row.
 */
export function placementFields(preset: PlacementPreset, page: number): FieldPlacement[] {
  const height = 0.07;
  const y = preset === "top-right" ? 0.05 : 0.85;
  const signature = { type: "signature" as const, label: "Client signature", page, y, height, width: 0.38 };
  const initials = { type: "initials" as const, label: "Initials", page, y, height, width: 0.11 };
  const date = { type: "date" as const, label: "Date", page, y, height, width: 0.18 };
  if (preset === "bottom-left") {
    return [
      { ...signature, x: 0.06 },
      { ...initials, x: 0.47 },
      { ...date, x: 0.61 },
    ];
  }
  // Signature in the right corner; initials/date to its left.
  return [
    { ...signature, x: 0.56 },
    { ...initials, x: 0.41 },
    { ...date, x: 0.2 },
  ];
}

/**
 * Stamp signature/initials/date onto an uploaded PDF at the stored field
 * coordinates (normalized, top-left origin) and append the audit page.
 */
export async function stampUploadedPdf(
  originalBytes: Uint8Array,
  fields: FieldPlacement[],
  input: StampInput,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(originalBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();

  const base64 = input.signaturePngDataUrl.replace(/^data:image\/png;base64,/, "");
  const signatureImage = await doc.embedPng(Buffer.from(base64, "base64"));

  for (const field of fields) {
    const page = pages[Math.min(Math.max(field.page, 1), pages.length) - 1];
    const { width: pageWidth, height: pageHeight } = page.getSize();
    const x = field.x * pageWidth;
    const w = field.width * pageWidth;
    const h = field.height * pageHeight;
    // Convert top-left normalized y to pdf-lib's bottom-left origin.
    const y = pageHeight - (field.y + field.height) * pageHeight;

    // Light backing so the stamp stays legible over document text.
    page.drawRectangle({ x, y, width: w, height: h, color: rgb(1, 1, 1), opacity: 0.85 });
    page.drawLine({ start: { x, y }, end: { x: x + w, y }, thickness: 1, color: MUTED });
    page.drawText(field.label, { x, y: y + h + 3, size: 8, font: bold, color: MUTED });

    if (field.type === "signature") {
      const scale = Math.min(w / signatureImage.width, h / signatureImage.height);
      const imgW = signatureImage.width * scale;
      const imgH = signatureImage.height * scale;
      page.drawImage(signatureImage, { x: x + 2, y: y + (h - imgH) / 2, width: imgW, height: imgH });
      const nameY = y - 13 >= 24 ? y - 13 : y + h + 14;
      page.drawText(`Signed by ${input.signerName}`, { x, y: nameY, size: 9, font, color: MUTED });
    } else if (field.type === "initials") {
      page.drawText(input.initials, { x: x + 4, y: y + h / 2 - 5, size: 14, font: bold, color: INK });
    } else if (field.type === "date") {
      page.drawText(input.date, { x: x + 4, y: y + h / 2 - 4, size: 11, font, color: INK });
    }
  }

  appendAuditPage(doc, font, bold, input);
  return doc.save();
}
