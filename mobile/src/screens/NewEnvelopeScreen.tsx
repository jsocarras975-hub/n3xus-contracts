import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { ApiError, createEnvelope, type CreatePayload } from "../api";
import { useAuth } from "../auth";
import { ErrorText, Field, PrimaryButton } from "../components";
import type { RootStackParamList } from "../navigation";
import { colors } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "NewEnvelope">;

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const PRESETS = [
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-right", label: "Bottom right" },
  { value: "top-right", label: "Top right" },
] as const;

interface PickedPdf {
  uri: string;
  name: string;
  size: number | null;
  base64: string | null;
}

function ChoiceRow<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.choiceRow}>
      {options.map((o) => (
        <TouchableOpacity
          key={o.value}
          style={[styles.choice, value === o.value && styles.choiceActive]}
          onPress={() => onChange(o.value)}
        >
          <Text style={[styles.choiceText, value === o.value && styles.choiceTextActive]}>
            {o.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function NewEnvelopeScreen({ navigation }: Props) {
  const { handleUnauthorized } = useAuth();
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [projectName, setProjectName] = useState("");
  const [feeDollars, setFeeDollars] = useState("");
  const [expiryDays, setExpiryDays] = useState("14");
  const [message, setMessage] = useState("");
  const [pdf, setPdf] = useState<PickedPdf | null>(null);
  const [preset, setPreset] = useState<(typeof PRESETS)[number]["value"]>("bottom-left");
  const [pageMode, setPageMode] = useState<"last" | "specific">("last");
  const [placementPage, setPlacementPage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pickPdf() {
    setError(null);
    const result = await DocumentPicker.getDocumentAsync({
      type: "application/pdf",
      copyToCacheDirectory: true,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    if (asset.size != null && asset.size > MAX_UPLOAD_BYTES) {
      setError("PDF is too large. The limit is 4 MB.");
      return;
    }
    setPdf({
      uri: asset.uri,
      name: asset.name,
      size: asset.size ?? null,
      base64: asset.base64 ?? null,
    });
  }

  async function onSubmit() {
    setBusy(true);
    setError(null);
    try {
      const payload: CreatePayload = {
        clientName: clientName.trim(),
        clientEmail: clientEmail.trim(),
        projectName: projectName.trim(),
        feeDollars: Number(feeDollars),
        expiryDays: Number(expiryDays) || 14,
        message: message.trim() || undefined,
      };
      if (!payload.clientName || !payload.projectName || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.clientEmail)) {
        setError("Client name, a valid client email, and project name are required.");
        return;
      }
      if (!Number.isFinite(payload.feeDollars) || payload.feeDollars < 0) {
        setError("Fee must be a number of dollars, zero or more.");
        return;
      }
      if (pdf) {
        const base64 =
          pdf.base64 ??
          (await FileSystem.readAsStringAsync(pdf.uri, {
            encoding: FileSystem.EncodingType.Base64,
          }));
        payload.pdfBase64 = base64;
        payload.pdfFileName = pdf.name;
        payload.placementPreset = preset;
        payload.placementPage = pageMode === "specific" ? Number(placementPage) : null;
        if (pageMode === "specific" && (!Number.isFinite(payload.placementPage) || (payload.placementPage as number) < 1)) {
          setError("Enter a valid signature page number.");
          return;
        }
      }
      const result = await createEnvelope(payload);
      navigation.replace("Created", {
        signingLink: result.signingLink,
        emailSent: result.emailSent,
        emailReason: result.emailReason,
        expiresAt: result.expiresAt,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await handleUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Could not create envelope.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
      <Field label="Client name" value={clientName} onChangeText={setClientName} autoCapitalize="words" />
      <Field
        label="Client email"
        value={clientEmail}
        onChangeText={setClientEmail}
        keyboardType="email-address"
        autoComplete="email"
      />
      <Field
        label="Project"
        value={projectName}
        onChangeText={setProjectName}
        autoCapitalize="sentences"
        placeholder="Website design and build for …"
      />
      <Field
        label="Total fee (USD)"
        value={feeDollars}
        onChangeText={setFeeDollars}
        keyboardType="decimal-pad"
        placeholder="1500"
      />
      <Field
        label="Signing link expires in (days)"
        value={expiryDays}
        onChangeText={setExpiryDays}
        keyboardType="number-pad"
      />
      <Field
        label="Message to client (optional)"
        value={message}
        onChangeText={setMessage}
        multiline
        autoCapitalize="sentences"
      />

      <Text style={styles.label}>Upload a PDF to sign instead (optional, max 4 MB)</Text>
      {pdf ? (
        <View style={styles.pdfBox}>
          <Text style={styles.pdfName}>{pdf.name}</Text>
          <TouchableOpacity onPress={() => setPdf(null)}>
            <Text style={styles.remove}>Remove</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity style={styles.pickButton} onPress={() => void pickPdf()}>
          <Text style={styles.pickText}>Choose PDF…</Text>
        </TouchableOpacity>
      )}

      {pdf ? (
        <>
          <Text style={styles.label}>Signature position</Text>
          <ChoiceRow options={PRESETS} value={preset} onChange={setPreset} />
          <Text style={styles.label}>Signature page</Text>
          <ChoiceRow
            options={[
              { value: "last" as const, label: "Last page" },
              { value: "specific" as const, label: "Specific page…" },
            ]}
            value={pageMode}
            onChange={setPageMode}
          />
          {pageMode === "specific" && (
            <Field
              label="Page number"
              value={placementPage}
              onChangeText={setPlacementPage}
              keyboardType="number-pad"
            />
          )}
          <Text style={styles.muted}>
            The client reviews your PDF and signs at the chosen position; initials and date
            are placed beside the signature. Make sure that corner of the page has room.
          </Text>
        </>
      ) : (
        <Text style={styles.muted}>
          Without an upload, the built-in N3xUs services agreement is filled with the client,
          project, and fee.
        </Text>
      )}

      <PrimaryButton
        title={busy ? "Creating…" : "Create and send for signing"}
        onPress={() => void onSubmit()}
        disabled={busy}
      />
      <ErrorText message={error} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.navy },
  label: { color: colors.ink, fontSize: 14, fontWeight: "600", marginTop: 14, marginBottom: 6 },
  muted: { color: colors.muted, fontSize: 14, marginVertical: 12, lineHeight: 20 },
  pickButton: {
    borderColor: colors.line,
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: "center",
  },
  pickText: { color: colors.accent, fontSize: 15, fontWeight: "600" },
  pdfBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.navyCard,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 8,
    padding: 14,
  },
  pdfName: { color: colors.ink, fontSize: 15, flexShrink: 1 },
  remove: { color: colors.bad, fontSize: 14, fontWeight: "600", marginLeft: 12 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: {
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  choiceActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  choiceText: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  choiceTextActive: { color: "#fff" },
});
