import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

vi.mock("../lib/api", async (orig) => ({ ...(await orig()), authApi: { me: vi.fn() } }));
import { authApi } from "../lib/api";
import { AuthProvider } from "../context/AuthContext";
import ProtectedRoute from "../components/ProtectedRoute";

const renderApp = () => render(
  <MemoryRouter initialEntries={["/secret"]}><AuthProvider>
    <Routes><Route path="/login" element={<p>Login page</p>} /><Route element={<ProtectedRoute />}><Route path="/secret" element={<p>Secret page</p>} /></Route></Routes>
  </AuthProvider></MemoryRouter>
);
beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });

describe("ProtectedRoute", () => {
  it("redirects visitors without a session to /login", async () => {
    renderApp();
    expect(await screen.findByText("Login page")).toBeInTheDocument();
    expect(authApi.me).not.toHaveBeenCalled();
  });
  it("lets a valid session through", async () => {
    localStorage.setItem("tm-token", "tok");
    authApi.me.mockResolvedValue({ data: { user: { id: "1", name: "Ada" } } });
    renderApp();
    expect(await screen.findByText("Secret page")).toBeInTheDocument();
  });
  it("sends an expired session to /login and clears the token", async () => {
    localStorage.setItem("tm-token", "old");
    authApi.me.mockRejectedValue({ response: { status: 401 } });
    renderApp();
    expect(await screen.findByText("Login page")).toBeInTheDocument();
    expect(localStorage.getItem("tm-token")).toBeNull();
  });
  it("keeps the token and offers a retry when the server is unreachable", async () => {
    localStorage.setItem("tm-token", "tok");
    authApi.me.mockRejectedValueOnce({ request: {} }).mockResolvedValueOnce({ data: { user: { id: "1", name: "Ada" } } });
    renderApp();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Can't reach the server/);
    expect(localStorage.getItem("tm-token")).toBe("tok");
    screen.getByRole("button", { name: "Try again" }).click();
    expect(await screen.findByText("Secret page")).toBeInTheDocument();
  });
});

describe("GuestRoute", () => {
  it("returns a signed-in visitor to the page they originally asked for", async () => {
    const { GuestRoute } = await import("../components/ProtectedRoute");
    localStorage.setItem("tm-token", "tok");
    authApi.me.mockResolvedValue({ data: { user: { id: "1", name: "Ada" } } });
    render(
      <MemoryRouter initialEntries={[{ pathname: "/login", state: { from: "/tasks?due=overdue" } }]}><AuthProvider>
        <Routes><Route element={<GuestRoute />}><Route path="/login" element={<p>Login page</p>} /></Route><Route path="/tasks" element={<p>Tasks page</p>} /><Route path="/" element={<p>Home</p>} /></Routes>
      </AuthProvider></MemoryRouter>
    );
    expect(await screen.findByText("Tasks page")).toBeInTheDocument();
  });
});
