import { validateLogin, validatePassword, validatePasswordChange, validateRegister, validateTask } from "../lib/validation";

const task = (o = {}) => ({ title: "Write", description: "", category: "Work", tags: [], dueDate: "", ...o });

describe("validatePassword", () => {
  it.each([["", /required/], ["short1", /8 characters/], ["12345678", /letter/], ["abcdefgh", /number/], ["a1".repeat(40), /at most 72/]])("rejects %j", (pw, msg) => {
    expect(validatePassword(pw)).toMatch(msg);
  });
  it("accepts a valid password", () => expect(validatePassword("Passw0rd!x")).toBe(""));
});

describe("validateLogin / validateRegister", () => {
  it("requires email and password", () => expect(validateLogin({ email: " ", password: "" })).toEqual({ email: "Email is required", password: "Password is required" }));
  it("rejects a malformed email", () => expect(validateLogin({ email: "nope", password: "x" }).email).toMatch(/valid email/));
  it("accepts good login input", () => expect(validateLogin({ email: "a@b.co", password: "x" })).toEqual({}));
  it("validates every register field", () => {
    const e = validateRegister({ name: "A", email: "bad", password: "short" });
    expect(Object.keys(e).sort()).toEqual(["email", "name", "password"]);
  });
  it("accepts good register input", () => expect(validateRegister({ name: "Ada", email: "ada@x.io", password: "Passw0rd!x" })).toEqual({}));
});

describe("validateTask", () => {
  it("requires a title", () => expect(validateTask(task({ title: "   " })).title).toMatch(/title/i));
  it("limits title length", () => expect(validateTask(task({ title: "x".repeat(121) })).title).toMatch(/120/));
  it("requires a category", () => expect(validateTask(task({ category: "" })).category).toBeTruthy());
  it("limits tags", () => expect(validateTask(task({ tags: Array(11).fill("t") })).tags).toBeTruthy());
  it("rejects malformed due dates", () => expect(validateTask(task({ dueDate: "17/05/2030" })).dueDate).toBeTruthy());
  it("passes a valid task", () => expect(validateTask(task({ dueDate: "2030-05-17", tags: ["a"] }))).toEqual({}));
});

describe("validatePasswordChange", () => {
  const base = { currentPassword: "Old-pass1", newPassword: "New-pass1x", confirm: "New-pass1x" };
  it("passes valid input", () => expect(validatePasswordChange(base)).toEqual({}));
  it("flags a mismatched confirmation", () => expect(validatePasswordChange({ ...base, confirm: "other" }).confirm).toMatch(/match/));
  it("rejects reusing the current password", () => expect(validatePasswordChange({ ...base, newPassword: "Old-pass1", confirm: "Old-pass1" }).newPassword).toBeTruthy());
  it("requires the current password", () => expect(validatePasswordChange({ ...base, currentPassword: "" }).currentPassword).toBeTruthy());
});
