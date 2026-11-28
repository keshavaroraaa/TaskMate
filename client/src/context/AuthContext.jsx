import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authApi, tokenStore, errorMessage } from "../lib/api";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

/** status: "loading" (checking a saved session) | "authed" | "anon" | "error" (server unreachable) */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(tokenStore.get() ? "loading" : "anon");
  const [bootError, setBootError] = useState("");

  const bootstrap = useCallback(async () => {
    if (!tokenStore.get()) { setStatus("anon"); return; }
    setStatus("loading");
    try {
      const { data } = await authApi.me();
      setUser(data.user);
      setStatus("authed");
    } catch (err) {
      if (err.response?.status === 401) { tokenStore.clear(); setStatus("anon"); }
      else { setBootError(errorMessage(err)); setStatus("error"); } // keep the token: the server may just be down
    }
  }, []);

  useEffect(() => { bootstrap(); }, [bootstrap]);

  // The API client fires this when a request comes back 401 for an expired/revoked token.
  useEffect(() => {
    const onUnauthorized = () => { setUser(null); setStatus("anon"); };
    window.addEventListener("tm:unauthorized", onUnauthorized);
    return () => window.removeEventListener("tm:unauthorized", onUnauthorized);
  }, []);

  const startSession = useCallback(({ user: u, token }) => {
    tokenStore.set(token);
    setUser(u);
    setStatus("authed");
  }, []);

  const login = useCallback(async (body) => { const { data } = await authApi.login(body); startSession(data); return data.user; }, [startSession]);
  const register = useCallback(async (body) => { const { data } = await authApi.register(body); startSession(data); return data.user; }, [startSession]);
  const logout = useCallback(() => { tokenStore.clear(); setUser(null); setStatus("anon"); }, []);

  const value = useMemo(
    () => ({ user, status, bootError, retryBootstrap: bootstrap, login, register, logout, setUser, startSession }),
    [user, status, bootError, bootstrap, login, register, logout, startSession]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
