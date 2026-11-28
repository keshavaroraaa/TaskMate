import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../lib/api", async (orig) => ({
  ...(await orig()),
  taskApi: { create: vi.fn(), update: vi.fn(), categories: vi.fn().mockResolvedValue({ data: ["Work", "Home"] }) },
}));
import { taskApi } from "../lib/api";
import { ToastProvider } from "../context/ToastContext";
import TaskModal from "../components/TaskModal";

const setup = (props = {}) => {
  const onClose = vi.fn(), onSaved = vi.fn();
  render(<ToastProvider><TaskModal onClose={onClose} onSaved={onSaved} {...props} /></ToastProvider>);
  return { onClose, onSaved };
};
beforeEach(() => vi.clearAllMocks());

describe("TaskModal", () => {
  it("won't submit without a title", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    expect(await screen.findByText("Give the task a title")).toBeInTheDocument();
    expect(taskApi.create).not.toHaveBeenCalled();
  });

  it("creates a task with the entered values, tags and a null due date", async () => {
    taskApi.create.mockResolvedValue({ data: { id: "1" } });
    const { onSaved } = setup();
    await userEvent.type(screen.getByLabelText("Title"), "  Ship release ");
    await userEvent.selectOptions(screen.getByLabelText("Priority"), "urgent");
    await userEvent.type(screen.getByLabelText("Add tag"), "API{enter}Release,");
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(taskApi.create).toHaveBeenCalledWith({ title: "Ship release", description: "", status: "todo", priority: "urgent", category: "General", tags: ["api", "release"], dueDate: null });
  });

  it("prefills defaults such as a due date or column", () => {
    setup({ defaults: { dueDate: "2030-05-17", status: "in_progress" } });
    expect(screen.getByLabelText("Due date")).toHaveValue("2030-05-17");
    expect(screen.getByLabelText("Status")).toHaveValue("in_progress");
  });

  it("edits an existing task and sends the update", async () => {
    taskApi.update.mockResolvedValue({ data: {} });
    const task = { id: "abc", title: "Old", description: "", status: "todo", priority: "low", category: "Work", tags: ["x"], dueDate: "2030-01-02" };
    const { onSaved } = setup({ task });
    const title = screen.getByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "New title");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(taskApi.update).toHaveBeenCalledWith("abc", expect.objectContaining({ title: "New title", priority: "low", tags: ["x"], dueDate: "2030-01-02" }));
  });

  it("shows server-side field errors without closing", async () => {
    taskApi.create.mockRejectedValue(Object.assign(new Error("x"), { response: { status: 400, data: { error: { code: "VALIDATION_ERROR", message: "bad", details: [{ field: "title", message: "Title is not allowed" }] } } } }));
    const { onSaved } = setup();
    await userEvent.type(screen.getByLabelText("Title"), "Something");
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    expect(await screen.findByText("Title is not allowed")).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("closes on Escape and on Cancel", async () => {
    const { onClose } = setup();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("removes a tag with its remove button", async () => {
    setup({ task: { id: "1", title: "T", description: "", status: "todo", priority: "low", category: "Work", tags: ["a", "b"], dueDate: null } });
    await userEvent.click(screen.getByRole("button", { name: "Remove tag a" }));
    expect(screen.queryByText("a")).not.toBeInTheDocument();
    expect(screen.getByText("b")).toBeInTheDocument();
  });
});
