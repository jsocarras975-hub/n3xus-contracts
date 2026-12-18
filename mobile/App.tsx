import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { clearToken, getToken } from "./src/api";
import { AuthContext } from "./src/auth";
import type { RootStackParamList } from "./src/navigation";
import LoginScreen from "./src/screens/LoginScreen";
import DashboardScreen from "./src/screens/DashboardScreen";
import NewEnvelopeScreen from "./src/screens/NewEnvelopeScreen";
import CreatedScreen from "./src/screens/CreatedScreen";
import EnvelopeDetailScreen from "./src/screens/EnvelopeDetailScreen";
import { colors } from "./src/theme";

const Stack = createNativeStackNavigator<RootStackParamList>();

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.navy,
    card: colors.navy,
    text: colors.ink,
    border: colors.line,
    primary: colors.accent,
  },
};

export default function App() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    getToken()
      .then((token) => setSignedIn(Boolean(token)))
      .catch(() => setSignedIn(false));
  }, []);

  const signOut = useCallback(async () => {
    await clearToken();
    setSignedIn(false);
  }, []);

  const auth = useMemo(
    () => ({
      signedIn: Boolean(signedIn),
      signIn: () => setSignedIn(true),
      signOut,
      handleUnauthorized: signOut,
    }),
    [signedIn, signOut],
  );

  if (signedIn === null) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.navy, justifyContent: "center" }}>
        <StatusBar style="light" />
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <AuthContext.Provider value={auth}>
      <NavigationContainer theme={navTheme}>
        <StatusBar style="light" />
        <Stack.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: colors.navy },
            headerTintColor: colors.ink,
            headerTitleStyle: { fontWeight: "800" },
            contentStyle: { backgroundColor: colors.navy },
          }}
        >
          {signedIn ? (
            <>
              <Stack.Screen
                name="Dashboard"
                component={DashboardScreen}
                options={{ title: "N3xUs Contracts" }}
              />
              <Stack.Screen
                name="NewEnvelope"
                component={NewEnvelopeScreen}
                options={{ title: "New envelope" }}
              />
              <Stack.Screen
                name="Created"
                component={CreatedScreen}
                options={{ title: "Sent", headerBackVisible: false }}
              />
              <Stack.Screen
                name="EnvelopeDetail"
                component={EnvelopeDetailScreen}
                options={({ route }) => ({ title: route.params.title })}
              />
            </>
          ) : (
            <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
          )}
        </Stack.Navigator>
      </NavigationContainer>
    </AuthContext.Provider>
  );
}
