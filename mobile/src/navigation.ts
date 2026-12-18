export type RootStackParamList = {
  Login: undefined;
  Dashboard: undefined;
  NewEnvelope: undefined;
  EnvelopeDetail: { id: string; title: string };
  Created: { signingLink: string; emailSent: boolean; emailReason: string | null; expiresAt: string };
};
