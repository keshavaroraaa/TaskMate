import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { LoadingBlock, ErrorBlock } from "./ui";

export default function ProtectedRoute() {
  const { status, bootError, retryBootstrap } = useAuth();
  const location = useLocation();
  if (status === "loading") return <div className="grid min-h-dvh place-items-center"><LoadingBlock label="Signing you in" /></div>;
  if (status === "error") return <div className="grid min-h-dvh place-items-center"><ErrorBlock message={bootError} onRetry={retryBootstrap} /></div>;
  if (status === "anon") return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

export function GuestRoute() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === "loading") return <div className="grid min-h-dvh place-items-center"><LoadingBlock /></div>;
  // Come back to the page that triggered the sign-in (set by ProtectedRoute), otherwise the dashboard.
  if (status === "authed") return <Navigate to={location.state?.from || "/dashboard"} replace />;
  return <Outlet />;
}
