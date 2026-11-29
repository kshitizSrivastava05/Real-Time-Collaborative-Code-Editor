
import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useSearchParams } from "react-router";

import Landing from "./pages/Landing";
import SignUp from "./pages/SignUp";
import SignIn from "./pages/SignIn";
import ProtectedRoute from "./components/ProtectedRoute";

const Workspace = lazy(() => import("./app/App"));

function WorkspacePage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <div className="workspace-loading">
            Loading workspace...
          </div>
        }
      >
        <Workspace />
      </Suspense>
    </ProtectedRoute>
  );
}

function HomePage() {
  const [searchParams] = useSearchParams();

  if (searchParams.get("room")) {
    return <WorkspacePage />;
  }

  return <Landing />;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />

      <Route path="/signup" element={<SignUp />} />

      <Route path="/signin" element={<SignIn />} />

      <Route path="/workspace/*" element={<WorkspacePage />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default AppRoutes;
