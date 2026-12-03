// Authentication context and session management.
/* eslint-disable react-refresh/only-export-components */

import { createContext, useContext, useEffect, useState } from "react";
import { loginUser, registerUser, verifyToken } from "../services/auth";

const AuthContext = createContext(null);
const TOKEN_KEY = "colab_access_token";
const MAX_TIMEOUT = 2_147_483_647;

// Read the expiry time from a standard JWT. The backend remains the authority
// for validating the token; this is only used to end the frontend session on time.
function getTokenExpiry(token) {
  try {
    const payloadPart = token.split(".")[1];

    if (!payloadPart) return null;

    const base64 = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const paddedBase64 = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      "="
    );
    const binaryPayload = atob(paddedBase64);
    const bytes = Uint8Array.from(binaryPayload, (char) => char.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    const expirySeconds = Number(payload.exp);

    return Number.isFinite(expirySeconds) ? expirySeconds * 1000 : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  // Validate a saved token when the app starts or whenever the token changes.
  // Also schedule logout at the JWT expiry time while the app remains open.
  useEffect(() => {
    let cancelled = false;
    let expiryTimeoutId;

    const clearSession = () => {
      try {
        localStorage.removeItem(TOKEN_KEY);
      } catch {
        // The in-memory session is still cleared if storage is unavailable.
      }

      if (!cancelled) {
        setToken(null);
        setUser(null);
        setLoading(false);
      }
    };

    if (!token) {
      setUser(null);
      setLoading(false);
      return undefined;
    }

    const expiryTime = getTokenExpiry(token);

    if (expiryTime !== null) {
      const expireSession = () => {
        const remainingTime = expiryTime - Date.now();

        if (remainingTime <= 0) {
          clearSession();
          return;
        }

        // setTimeout has a maximum reliable delay of 2^31 - 1 milliseconds.
        expiryTimeoutId = window.setTimeout(
          expireSession,
          Math.min(remainingTime, MAX_TIMEOUT)
        );
      };

      expireSession();
    }

    async function checkAuth() {
      try {
        if (expiryTime !== null && expiryTime <= Date.now()) {
          clearSession();
          return;
        }

        const userData = await verifyToken(token);

        if (cancelled) return;

        // Do not restore a session if the token expired while verification ran.
        if (expiryTime !== null && expiryTime <= Date.now()) {
          clearSession();
          return;
        }

        setUser(userData);
      } catch {
        if (!cancelled) {
          clearSession();
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    checkAuth();

    return () => {
      cancelled = true;
      if (expiryTimeoutId) {
        window.clearTimeout(expiryTimeoutId);
      }
    };
  }, [token]);

  // Register a new user.
  async function signup(userData) {
    return registerUser(userData);
  }

  // Log in and verify the token before saving the session.
  async function login(credentials) {
    const response = await loginUser(credentials);
    const newToken = response?.access_token;

    if (!newToken) {
      throw new Error("Login response did not contain an access token.");
    }

    const expiryTime = getTokenExpiry(newToken);

    if (expiryTime !== null && expiryTime <= Date.now()) {
      throw new Error("Your login token has already expired. Please sign in again.");
    }

    try {
      const userData = await verifyToken(newToken);

      if (expiryTime !== null && expiryTime <= Date.now()) {
        throw new Error("Your login token has expired. Please sign in again.");
      }

      localStorage.setItem(TOKEN_KEY, newToken);
      setUser(userData);
      setToken(newToken);

      return userData;
    } catch (error) {
      localStorage.removeItem(TOKEN_KEY);
      setUser(null);
      setToken(null);
      throw error;
    }
  }

  // Log out the current user.
  function logout() {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Clear the in-memory session even if localStorage is unavailable.
    }

    setToken(null);
    setUser(null);
  }

  const value = {
    user,
    loading,
    isAuthenticated: Boolean(user && token),
    signup,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Access authentication functionality from any component inside AuthProvider.
export function useAuth() {
  return useContext(AuthContext);
}
