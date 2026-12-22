import { validateLogin, validateRegister } from "./validation";

const ok = { name: "Siti", email: "siti@example.com", password: "secret123", confirmPassword: "secret123" };
type RegisterCase = [Partial<typeof ok>, keyof typeof ok, string];

test("valid registration has no errors", () => {
  expect(validateRegister(ok)).toEqual({});
});

test.each<RegisterCase>([
  [{ name: " " }, "name", "Enter your name."],
  [{ email: "siti@" }, "email", "Enter a valid email address."],
  [{ password: "short", confirmPassword: "short" }, "password", "Use at least 8 characters."],
  [{ password: "a".repeat(65), confirmPassword: "a".repeat(65) }, "password", "Use 64 characters or fewer."],
  [
    { password: "é".repeat(40), confirmPassword: "é".repeat(40) },
    "password",
    "This password is too long. Use fewer special characters.",
  ],
  [{ confirmPassword: "secret124" }, "confirmPassword", "Passwords do not match."],
])("registration error %#", (change, field, message) => {
  expect(validateRegister({ ...ok, ...change })).toEqual({ [field]: message });
});

test("login needs email and password", () => {
  expect(validateLogin({ email: "", password: "" })).toEqual({
    email: "Enter a valid email address.",
    password: "Enter your password.",
  });
});
