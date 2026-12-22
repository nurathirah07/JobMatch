import { validateLogin, validateRegister, validateResumeFile } from "./validation";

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

const file = (name: string, size: number) => new File([new Uint8Array(size)], name);

test.each<[string, number, string | null]>([
  ["cv.pdf", 1000, null],
  ["CV.DOCX", 1000, null],
  ["cv.doc", 1000, "Upload a PDF or DOCX file."],
  ["cv.pdf", 5 * 1024 * 1024 + 1, "The file is larger than 5 MB."],
  ["cv.pdf", 0, "This file is empty."],
])("validateResumeFile(%s, %i bytes)", (name, size, expected) => {
  expect(validateResumeFile(file(name, size))).toBe(expected);
});
