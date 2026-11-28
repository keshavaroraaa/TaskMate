import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TaskRow from "../components/TaskRow";

const base = { id: "1", title: "Pay bill", description: "", status: "todo", priority: "high", category: "Home", tags: ["bills"], dueDate: "2030-06-14" };
const setup = (task = {}) => {
  const h = { onToggle: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() };
  render(<ul><TaskRow task={{ ...base, ...task }} today="2030-06-15" {...h} /></ul>);
  return h;
};

describe("TaskRow", () => {
  it("marks overdue tasks for assistive tech and shows priority, category and tags", () => {
    setup();
    expect(screen.getByText(/overdue/)).toBeInTheDocument();
    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(screen.getByText("bills")).toBeInTheDocument();
  });
  it("does not flag a completed task as overdue", () => {
    setup({ status: "completed" });
    expect(screen.queryByText(/overdue/)).not.toBeInTheDocument();
  });
  it("toggles completion from the checkbox", async () => {
    const h = setup();
    const box = screen.getByRole("checkbox", { name: 'Complete "Pay bill"' });
    expect(box).toHaveAttribute("aria-checked", "false");
    await userEvent.click(box);
    expect(h.onToggle).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }));
  });
  it("offers Reopen for completed tasks", () => {
    setup({ status: "completed" });
    expect(screen.getByRole("checkbox", { name: 'Reopen "Pay bill"' })).toHaveAttribute("aria-checked", "true");
  });
  it("opens the editor when the title is clicked", async () => {
    const h = setup();
    await userEvent.click(screen.getByRole("button", { name: /^Pay bill/ }));
    expect(h.onEdit).toHaveBeenCalledTimes(1);
  });
  it("edits and deletes from the actions menu", async () => {
    const h = setup();
    await userEvent.click(screen.getByRole("button", { name: /Actions for/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(h.onDelete).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: /Actions for/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    expect(h.onEdit).toHaveBeenCalledTimes(1);
  });
  it("closes the menu on Escape", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: /Actions for/ }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
