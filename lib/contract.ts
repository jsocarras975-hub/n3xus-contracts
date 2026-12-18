export interface AgreementData {
  clientName: string;
  projectName: string;
  feeCents: number;
  currency: string;
  envelopeId: string;
}

export function formatFee(feeCents: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(feeCents / 100);
}

export const CONSENT_TEXT_VERSION = "2026-12-18";
export const CONSENT_TEXT =
  "I agree to sign this document electronically and understand that my electronic signature is legally binding, with the same effect as a handwritten signature.";

/** Built-in N3xUs services agreement. Edit this language with your own counsel before relying on it. */
export function agreementParagraphs(d: AgreementData): string[] {
  const fee = formatFee(d.feeCents, d.currency);
  return [
    `This Services Agreement (the "Agreement") is between N3xUs Konc3pt'z ("N3xUs") and ${d.clientName} ("Client") for the project described below.`,
    `1. Project. N3xUs will design and build: ${d.projectName}. The scope includes the pages, features, and deliverables discussed and confirmed in writing between N3xUs and Client before work begins. Work outside that confirmed scope requires a written change agreement and may affect price and timeline.`,
    `2. Fee. The total project fee is ${fee}. Unless otherwise agreed in writing, 50% is due before work begins and the remaining 50% is due on delivery, before final files, credentials, or launch access are transferred.`,
    `3. Client responsibilities. Client will provide content, images, logins, and feedback in a timely manner. Delays in providing materials or approvals may extend the delivery timeline. Client confirms they have the right to use any materials they provide.`,
    `4. Revisions. The fee includes two rounds of reasonable revisions to the delivered design. Additional revisions or new features are billed at a rate agreed in writing before that work starts.`,
    `5. Ownership. On receipt of full payment, Client owns the final delivered website and its content. N3xUs retains ownership of its pre-existing tools, code libraries, and know-how, and may display the finished project in its portfolio unless Client asks in writing not to.`,
    `6. Third-party services. Hosting, domains, plugins, fonts, stock media, and other third-party services are billed at cost or paid directly by Client, and remain subject to those providers' terms.`,
    `7. Warranty and liability. N3xUs will fix defects in the delivered work reported within 30 days of delivery at no charge. To the maximum extent permitted by law, neither party is liable for indirect or consequential damages, and N3xUs's total liability under this Agreement will not exceed the fees paid.`,
    `8. Cancellation. Either party may cancel in writing. Client pays for work completed up to the cancellation date; deposits for work already performed are non-refundable.`,
    `9. Electronic signatures. The parties agree this Agreement may be signed electronically, and electronic signatures have the same effect as handwritten signatures. A signing audit record is attached to the completed document.`,
    `Envelope ID: ${d.envelopeId}`,
  ];
}
