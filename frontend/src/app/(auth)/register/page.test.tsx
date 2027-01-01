import { fireEvent, render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";

import RegisterPage from "./page";

const mockRegister = jest.fn();
jest.mock("@/lib/auth", () => ({ useAuth: () => ({ register: mockRegister }) }));

beforeEach(() => {
  mockRegister.mockReset();
});

function fill(values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

test("an empty form shows an error under each field and sends nothing", () => {
  render(<RegisterPage />);
  fill({ "Confirm password": "x" });
  fireEvent.click(screen.getByRole("button", { name: /create/i }));

  expect(screen.getByText("Enter your name.")).toBeInTheDocument();
  expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
  expect(screen.getByText("Use at least 8 characters.")).toBeInTheDocument();
  expect(screen.getByText("Passwords do not match.")).toBeInTheDocument();
  expect(screen.getByLabelText("Name")).toHaveFocus();
  expect(mockRegister).not.toHaveBeenCalled();
});

test("an email already in use shows under Email", async () => {
  mockRegister.mockRejectedValue(new ApiError(409, "An account with this email already exists."));
  render(<RegisterPage />);
  fill({ Name: "Siti", Email: "siti@example.com", Password: "secret123", "Confirm password": "secret123" });
  fireEvent.click(screen.getByRole("button", { name: /create/i }));

  expect(await screen.findByText("An account with this email already exists.")).toBeInTheDocument();
  expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a server failure shows in an alert", async () => {
  mockRegister.mockRejectedValue(new ApiError(0, "Cannot reach the server. Check your connection and try again."));
  render(<RegisterPage />);
  fill({ Name: "Siti", Email: "siti@example.com", Password: "secret123", "Confirm password": "secret123" });
  fireEvent.click(screen.getByRole("button", { name: /create/i }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Cannot reach the server.");
});
