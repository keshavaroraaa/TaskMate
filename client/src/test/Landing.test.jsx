import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// jsdom has no layout engine: stub the observers that scroll-linked animation and FitBox rely on.
beforeAll(() => {
  class RO { observe() {} unobserve() {} disconnect() {} }
  class IO { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
  vi.stubGlobal("ResizeObserver", RO);
  vi.stubGlobal("IntersectionObserver", IO);
});

import Landing from "../pages/Landing";
import { ThemeProvider } from "../context/ThemeContext";

const renderLanding = () => render(<MemoryRouter><ThemeProvider><Landing /></ThemeProvider></MemoryRouter>);

describe("Landing page", () => {
  it("renders the headline and the sign-up / sign-in calls to action", () => {
    renderLanding();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Today,\s*in\s*order/);
    const start = screen.getAllByRole("link", { name: /get started/i });
    expect(start.length).toBeGreaterThan(0);
    start.forEach((a) => expect(a).toHaveAttribute("href", "/register"));
    screen.getAllByRole("link", { name: /^sign in$/i }).forEach((a) => expect(a).toHaveAttribute("href", "/login"));
  });
  it("states that the product preview uses sample data", () => {
    renderLanding();
    expect(screen.getByText(/sample data shown/i)).toBeInTheDocument();
  });
  it("hides the decorative product previews from assistive technology", () => {
    const { container } = renderLanding();
    const previews = container.querySelectorAll("[aria-hidden='true'][inert], [aria-hidden=''][inert]");
    expect(previews.length).toBeGreaterThan(0);
  });
  it("describes each product chapter in text (not only in the visuals)", () => {
    renderLanding();
    expect(screen.getByText(/Start with what's due/)).toBeInTheDocument();
    expect(screen.getByText(/Move work with your hands/)).toBeInTheDocument();
    expect(screen.getByText(/See the week at a glance/)).toBeInTheDocument();
  });
});
