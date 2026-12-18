import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { ApiError, formatFee, listEnvelopes, type Envelope } from "../api";
import { useAuth } from "../auth";
import { ErrorText, PrimaryButton, StatusChip } from "../components";
import type { RootStackParamList } from "../navigation";
import { colors } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Dashboard">;

export default function DashboardScreen({ navigation }: Props) {
  const { signOut, handleUnauthorized } = useAuth();
  const [envelopes, setEnvelopes] = useState<Envelope[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setEnvelopes(await listEnvelopes());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await handleUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Could not load envelopes.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [handleUnauthorized]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Envelopes</Text>
        <TouchableOpacity onPress={() => void signOut()}>
          <Text style={styles.signOut}>Sign out</Text>
        </TouchableOpacity>
      </View>
      <PrimaryButton title="+ New envelope" onPress={() => navigation.navigate("NewEnvelope")} />
      <ErrorText message={error} />
      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={envelopes}
          keyExtractor={(e) => e.id}
          style={{ marginTop: 16 }}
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
          ListEmptyComponent={
            <Text style={styles.muted}>No envelopes yet. Send your first client agreement.</Text>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              onPress={() =>
                navigation.navigate("EnvelopeDetail", { id: item.id, title: item.projectName })
              }
            >
              <View style={styles.cardTop}>
                <Text style={styles.client}>{item.clientName}</Text>
                <StatusChip status={item.status} />
              </View>
              <Text style={styles.muted}>{item.projectName}</Text>
              <Text style={styles.muted}>
                {formatFee(item.feeCents, item.currency)} · expires{" "}
                {new Date(item.expiresAt).toLocaleDateString()}
              </Text>
              {item.signerEmail ? <Text style={styles.muted}>{item.signerEmail}</Text> : null}
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.navy, padding: 20 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: colors.ink, fontSize: 26, fontWeight: "800" },
  signOut: { color: colors.accent, fontSize: 15, fontWeight: "600" },
  card: {
    backgroundColor: colors.navyCard,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  client: { color: colors.ink, fontSize: 17, fontWeight: "700", flexShrink: 1 },
  muted: { color: colors.muted, fontSize: 14, marginTop: 2 },
});
