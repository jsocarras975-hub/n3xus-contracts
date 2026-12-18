import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { ApiError, formatFee, getEnvelope, type EnvelopeDetail } from "../api";
import { useAuth } from "../auth";
import { ErrorText, StatusChip } from "../components";
import type { RootStackParamList } from "../navigation";
import { colors } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "EnvelopeDetail">;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

export default function EnvelopeDetailScreen({ route }: Props) {
  const { handleUnauthorized } = useAuth();
  const [detail, setDetail] = useState<EnvelopeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setDetail(await getEnvelope(route.params.id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await handleUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Could not load envelope.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [route.params.id, handleUnauthorized]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const e = detail?.envelope;
  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load();
          }}
          tintColor={colors.accent}
        />
      }
    >
      <ErrorText message={error} />
      {e && detail && (
        <>
          <View style={styles.cardTop}>
            <Text style={styles.title}>{e.clientName}</Text>
            <StatusChip status={e.status} />
          </View>
          <Text style={styles.muted}>{e.title}</Text>
          <View style={styles.card}>
            <Row label="Project" value={e.projectName} />
            <Row label="Fee" value={formatFee(e.feeCents, e.currency)} />
            <Row label="Signer" value={e.signerName ?? "—"} />
            <Row label="Signer email" value={e.signerEmail ?? "—"} />
            <Row label="Signer status" value={e.signerStatus ?? "—"} />
            <Row label="Created" value={new Date(e.createdAt).toLocaleString()} />
            <Row label="Expires" value={new Date(e.expiresAt).toLocaleString()} />
            {e.completedAt && (
              <Row label="Completed" value={new Date(e.completedAt).toLocaleString()} />
            )}
            {e.message ? <Row label="Message" value={e.message} /> : null}
          </View>

          <Text style={styles.section}>Documents</Text>
          {detail.documents.length === 0 ? (
            <Text style={styles.muted}>No documents recorded.</Text>
          ) : (
            detail.documents.map((d, i) => (
              <View key={i} style={styles.card}>
                <Row label="Kind" value={d.kind} />
                <Row label="Size" value={`${(d.sizeBytes / 1024).toFixed(1)} KB`} />
                <Text style={styles.sha}>SHA-256 {d.sha256}</Text>
              </View>
            ))
          )}

          <Text style={styles.section}>Audit timeline</Text>
          {detail.auditEvents.map((a, i) => (
            <View key={i} style={styles.auditRow}>
              <View style={styles.dot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.auditEvent}>{a.event.replace(/_/g, " ")}</Text>
                <Text style={styles.muted}>
                  {new Date(a.createdAt).toLocaleString()}
                  {a.ipAddress ? ` · ${a.ipAddress}` : ""}
                </Text>
              </View>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.navy },
  center: { flex: 1, backgroundColor: colors.navy, justifyContent: "center" },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: colors.ink, fontSize: 24, fontWeight: "800", flexShrink: 1 },
  muted: { color: colors.muted, fontSize: 14, marginTop: 4 },
  card: {
    backgroundColor: colors.navyCard,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
  },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, gap: 16 },
  rowLabel: { color: colors.muted, fontSize: 14 },
  rowValue: { color: colors.ink, fontSize: 14, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  section: { color: colors.ink, fontSize: 18, fontWeight: "800", marginTop: 24, marginBottom: 8 },
  sha: { color: colors.muted, fontSize: 11, marginTop: 6 },
  auditRow: { flexDirection: "row", gap: 12, paddingVertical: 8, alignItems: "flex-start" },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.gold,
    marginTop: 5,
  },
  auditEvent: { color: colors.ink, fontSize: 15, fontWeight: "700", textTransform: "capitalize" },
});
