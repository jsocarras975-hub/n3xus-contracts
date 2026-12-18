import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { ApiError, login } from "../api";
import { useAuth } from "../auth";
import { ErrorText, Field, PrimaryButton } from "../components";
import { colors } from "../theme";

export default function LoginScreen() {
  const { signIn } = useAuth();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit() {
    if (!password) return;
    setBusy(true);
    setError(null);
    try {
      await login(password);
      signIn();
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "Wrong password."
          : err instanceof Error
            ? err.message
            : "Login failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.brand}>
        N3xUs <Text style={{ color: colors.gold }}>Contracts</Text>
      </Text>
      <Text style={styles.muted}>Sign in with your admin password.</Text>
      <View style={{ height: 24 }} />
      <Field
        label="Admin password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="password"
        onSubmitEditing={onSubmit}
        returnKeyType="go"
      />
      <PrimaryButton title={busy ? "Signing in…" : "Sign in"} onPress={onSubmit} disabled={busy || !password} />
      <ErrorText message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.navy, padding: 24, justifyContent: "center" },
  brand: { color: colors.ink, fontSize: 32, fontWeight: "800" },
  muted: { color: colors.muted, fontSize: 15, marginTop: 6 },
});
