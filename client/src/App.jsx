import { lazy, Suspense } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { TaskEditorProvider } from "./context/TaskEditorContext";
import { useAuth } from "./context/AuthContext";
import ProtectedRoute, { GuestRoute } from "./components/ProtectedRoute";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import Tasks from "./pages/Tasks";
import Board from "./pages/Board";
import CalendarPage from "./pages/Calendar";
import Activity from "./pages/Activity";
import SettingsPage from "./pages/Settings";
import { EmptyState, Button, LoadingBlock } from "./components/ui";
import { SearchX } from "lucide-react";

// Heavy, visitor-only or rarely-visited screens are code-split: the 3D landing page and the ~440 kB charts
// chunk are only downloaded by people who actually open them.
const Landing = lazy(() => import("./pages/Landing"));
const Analytics = lazy(() => import("./pages/Analytics"));

const NotFound = () => (
  <EmptyState icon={SearchX} title="Page not found" action={<Link to="/dashboard"><Button>Back to dashboard</Button></Link>}>That address doesn't match anything in TaskMate.</EmptyState>
);

/** "/" is the public landing page for visitors, and a redirect to the dashboard for signed-in users. */
function Home() {
  const { status } = useAuth();
  if (status === "loading") return <div className="grid min-h-dvh place-items-center"><LoadingBlock /></div>;
  if (status === "authed") return <Navigate to="/dashboard" replace />;
  return <Suspense fallback={<div className="min-h-dvh" />}><Landing /></Suspense>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route element={<GuestRoute />}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<TaskEditorProvider><Layout /></TaskEditorProvider>}>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="tasks" element={<Tasks />} />
          <Route path="board" element={<Board />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="analytics" element={<Suspense fallback={<LoadingBlock />}><Analytics /></Suspense>} />
          <Route path="activity" element={<Activity />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
