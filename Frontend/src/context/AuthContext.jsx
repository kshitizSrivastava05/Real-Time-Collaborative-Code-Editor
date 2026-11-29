// All authentication logic contexts


/* eslint-disable react-refresh/only-export-components */

import { createContext, useContext, useEffect, useState } from "react";
import { loginUser, registerUser, verifyToken } from "../services/auth";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Check for an existing token when the app starts.
  useEffect(() => {
    async function checkAuth() {
      const token = localStorage.getItem("colab_access_token");

      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const userData = await verifyToken(token);
        setUser(userData);
      } catch {
        localStorage.removeItem("colab_access_token");
        setUser(null);
      } finally {
        setLoading(false);
      }
    }

    checkAuth();
  }, []);

  // Register a new user.
  async function signup(userData) {
    return await registerUser(userData);
  }

  // Login an existing user.
  async function login(credentials) {
    const response = await loginUser(credentials);

    const token = response.access_token;

    localStorage.setItem("colab_access_token", token);

    const userData = await verifyToken(token);
    setUser(userData);

    return userData;
  }

  // Logout the current user.
  function logout() {
    localStorage.removeItem("colab_access_token");
    setUser(null);
  }

  const value = {
    user,
    loading,
    isAuthenticated: !!user,
    signup,
    login,
    logout,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

// Access authentication functionality from any component.
export function useAuth() {
  return useContext(AuthContext);
}
