import React, { useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { PrimaryButton } from "../components";
import type { RootStackParamList } from "../navigation";
import { colors } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Created">;

export default function CreatedScreen({ navigation, route }: Props) {
  const { signingLink, emailSent, emailReason, expiresAt } = route.params;
  const [shared, setShared] = useState(false);

  async function share() {
    const result = await Share.share({
      message: `Please review and sign your N3xUs agreement: ${signingLink}`,
      url: signingLink,
    });
    if (result.action === Share.sharedAction) setShared(true);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Envelope created ✓</Text>
      <Text style={styles.muted}>
        {emailSent
          ? "The signing email was sent to the client."
          : `Email was not sent (${emailReason ?? "not configured"}). Send this link to the client yourself:`}
      </Text>
      <Text selectable style={styles.link}>
        {signingLink}
      </Text>
      <Text style={styles.muted}>Expires {new Date(expiresAt).toLocaleString()}.</Text>
      <PrimaryButton title={shared ? "Shared ✓ — share again" : "Share signing link"} onPress={() => void share()} />
      <PrimaryButton title="Back to dashboard" onPress={() => navigation.popToTop()} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.navy, padding: 24, justifyContent: "center" },
  title: { color: colors.ok, fontSize: 26, fontWeight: "800", marginBottom: 12 },
  muted: { color: colors.muted, fontSize: 15, lineHeight: 21, marginBottom: 12 },
  link: { color: colors.accent, fontSize: 15, marginBottom: 12 },
});
