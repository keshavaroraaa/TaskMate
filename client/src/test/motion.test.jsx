import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AnimatedNumber from "../components/AnimatedNumber";
import { useMedia } from "../hooks/useMedia";
import { dayLabel, groupByDay } from "../pages/Activity";

describe("AnimatedNumber", () => {
  it("counts up to the final value and keeps the suffix", async () => {
    render(<AnimatedNumber value={45} suffix="%" duration={0.1} />);
    await waitFor(() => expect(screen.getByText("45%")).toBeInTheDocument(), { timeout: 2000 });
  });
  it("re-animates to a new value", async () => {
    const { rerender } = render(<AnimatedNumber value={3} duration={0.05} />);
    await waitFor(() => expect(screen.getByText("3")).toBeInTheDocument(), { timeout: 2000 });
    rerender(<AnimatedNumber value={9} duration={0.05} />);
    await waitFor(() => expect(screen.getByText("9")).toBeInTheDocument(), { timeout: 2000 });
  });
});

describe("useMedia", () => {
  it("reflects the query and updates when it changes", () => {
    let listener; let matches = false;
    window.matchMedia = (q) => ({ get matches() { return matches; }, media: q, addEventListener: (_, cb) => { listener = cb; }, removeEventListener() {} });
    function Probe() { return <p>{useMedia("(min-width: 1024px)") ? "wide" : "narrow"}</p>; }
    render(<Probe />);
    expect(screen.getByText("narrow")).toBeInTheDocument();
    matches = true;
    act(() => listener());
    expect(screen.getByText("wide")).toBeInTheDocument();
  });
});

describe("activity grouping", () => {
  const at = (day, h = 10) => new Date(`${day}T${String(h).padStart(2, "0")}:00:00`).toISOString();
  it("labels today and yesterday and groups consecutive entries by local day", () => {
    const entries = [
      { id: "1", createdAt: at("2030-06-15", 12) }, { id: "2", createdAt: at("2030-06-15", 9) },
      { id: "3", createdAt: at("2030-06-14", 18) }, { id: "4", createdAt: at("2030-06-01", 8) },
    ];
    const g = groupByDay(entries, "2030-06-15");
    expect(g.map((x) => [x.label.slice(0, 9), x.items.length])).toEqual([["Today", 2], ["Yesterday", 1], [g[2].label.slice(0, 9), 1]]);
    expect(dayLabel(at("2030-06-15"), "2030-06-15")).toBe("Today");
    expect(g[2].label).toMatch(/June/);
  });
});
