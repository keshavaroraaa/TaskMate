import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

vi.mock("../lib/api", async (orig) => ({ ...(await orig()), authApi: { login: vi.fn(), register: vi.fn(), me: vi.fn() } }));
import { authApi } from "../lib/api";
import { AuthProvider } from "../context/AuthContext";
import { ToastProvider } from "../context/ToastContext";
import Login from "../pages/Login";
import Register from "../pages/Register";

const renderAt = (path) => render(
  <MemoryRouter initialEntries={[path]}><ToastProvider><AuthProvider>
    <Routes><Route path="/login" element={<Login />} /><Route path="/register" element={<Register />} /><Route path="/" element={<p>Dashboard home</p>} /></Routes>
  </AuthProvider></ToastProvider></MemoryRouter>
);
const apiError = (status, code, message, details) => Object.assign(new Error(message), { response: { status, data: { error: { code, message, details } } } });

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });

describe("Login", () => {
  it("shows validation errors and does not call the API", async () => {
    renderAt("/login");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Email is required")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it("flags a malformed email", async () => {
    renderAt("/login");
    await userEvent.type(screen.getByLabelText("Email"), "nope");
    await userEvent.type(screen.getByLabelText("Password"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
  });

  it("signs in, stores the token and navigates home", async () => {
    authApi.login.mockResolvedValue({ data: { user: { id: "1", name: "Ada", email: "ada@x.io" }, token: "tok" } });
    renderAt("/login");
    await userEvent.type(screen.getByLabelText("Email"), "  ada@x.io ");
    await userEvent.type(screen.getByLabelText("Password"), "Passw0rd!x");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Dashboard home")).toBeInTheDocument();
    expect(authApi.login).toHaveBeenCalledWith({ email: "ada@x.io", password: "Passw0rd!x" });
    expect(localStorage.getItem("tm-token")).toBe("tok");
  });

  it("shows the server's message on bad credentials and stays on the page", async () => {
    authApi.login.mockRejectedValue(apiError(401, "INVALID_CREDENTIALS", "Incorrect email or password"));
    renderAt("/login");
    await userEvent.type(screen.getByLabelText("Email"), "ada@x.io");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password");
    expect(localStorage.getItem("tm-token")).toBeNull();
  });

  it("toggles password visibility", async () => {
    renderAt("/login");
    const input = screen.getByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(input).toHaveAttribute("type", "text");
  });

  it("disables the button while signing in", async () => {
    let resolve;
    authApi.login.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderAt("/login");
    await userEvent.type(screen.getByLabelText("Email"), "ada@x.io");
    await userEvent.type(screen.getByLabelText("Password"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled());
    resolve({ data: { user: { id: "1", name: "A", email: "a@b.co" }, token: "t" } });
  });
});

describe("Register", () => {
  it("validates the password rules inline", async () => {
    renderAt("/register");
    await userEvent.type(screen.getByLabelText("Name"), "Ada");
    await userEvent.type(screen.getByLabelText("Email"), "ada@x.io");
    await userEvent.type(screen.getByLabelText("Password"), "onlyletters");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Include at least one number")).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it("maps a 409 to an inline email error", async () => {
    authApi.register.mockRejectedValue(apiError(409, "CONFLICT", "exists"));
    renderAt("/register");
    await userEvent.type(screen.getByLabelText("Name"), "Ada");
    await userEvent.type(screen.getByLabelText("Email"), "ada@x.io");
    await userEvent.type(screen.getByLabelText("Password"), "Passw0rd!x");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("An account with this email already exists")).toBeInTheDocument();
  });
});
