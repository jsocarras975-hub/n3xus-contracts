import React, { createContext, useContext } from "react";

export interface AuthContextValue {
  signedIn: boolean;
  signIn: () => void;
  signOut: () => Promise<void>;
  /** Call when any API request returns 401. */
  handleUnauthorized: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue>({
  signedIn: false,
  signIn: () => {},
  signOut: async () => {},
  handleUnauthorized: async () => {},
});

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
