// Protected DashBoard Routes


import { Navigate } from "react-router";
import { useAuth } from "../context/AuthContext";

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <p>Checking authentication...</p>;
  }

  return isAuthenticated
    ? children
    : <Navigate to="/signin" replace />;
}

export default ProtectedRoute;
