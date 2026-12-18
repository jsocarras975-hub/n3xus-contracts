import * as SecureStore from "expo-secure-store";

export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? "https://n3xus-contracts.vercel.app"
).replace(/\/$/, "");

const TOKEN_KEY = "n3xus_admin_token";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearToken(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}, authed = true): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (authed) {
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "Network error. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      (data.message as string) || (data.error as string) || `Request failed (${res.status})`,
    );
  }
  return data as T;
}

export interface Envelope {
  id: string;
  title: string;
  clientName: string;
  projectName: string;
  feeCents: number;
  currency: string;
  status: string;
  expiresAt: string;
  completedAt: string | null;
  createdAt: string;
  signerName: string | null;
  signerEmail: string | null;
  signerStatus: string | null;
  signerSignedAt: string | null;
}

export interface EnvelopeDetail {
  envelope: Envelope & {
    message: string | null;
    signerViewedAt: string | null;
    signerConsentAt: string | null;
  };
  auditEvents: {
    event: string;
    ipAddress: string | null;
    documentSha256: string | null;
    createdAt: string;
  }[];
  documents: {
    kind: string;
    blobPathname: string | null;
    sha256: string;
    sizeBytes: number;
    createdAt: string;
  }[];
}

export interface CreateResult {
  envelopeId: string;
  signingLink: string;
  emailSent: boolean;
  emailReason: string | null;
  expiresAt: string;
  documentType: "uploaded" | "built-in";
}

export async function login(password: string): Promise<void> {
  const data = await request<{ ok: boolean; token: string }>(
    "/api/login",
    { method: "POST", body: JSON.stringify({ password }) },
    false,
  );
  await setToken(data.token);
}

export async function listEnvelopes(): Promise<Envelope[]> {
  const data = await request<{ envelopes: Envelope[] }>("/api/envelopes");
  return data.envelopes;
}

export async function getEnvelope(id: string): Promise<EnvelopeDetail> {
  return request<EnvelopeDetail>(`/api/envelopes/${id}`);
}

export interface CreatePayload {
  clientName: string;
  clientEmail: string;
  projectName: string;
  feeDollars: number;
  expiryDays: number;
  message?: string;
  pdfBase64?: string;
  pdfFileName?: string;
  placementPreset?: string;
  placementPage?: number | null;
}

export async function createEnvelope(payload: CreatePayload): Promise<CreateResult> {
  return request<CreateResult>("/api/envelopes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function formatFee(feeCents: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    feeCents / 100,
  );
}
