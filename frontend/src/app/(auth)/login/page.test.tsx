import { fireEvent, render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";

import LoginPage from "./page";

const mockLogin = jest.fn();
jest.mock("@/lib/auth", () => ({ useAuth: () => ({ login: mockLogin }) }));

beforeEach(() => {
  mockLogin.mockReset();
});

test("an empty form shows an error under each field and sends nothing", () => {
  render(<LoginPage />);
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));

  expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
  expect(screen.getByText("Enter your password.")).toBeInTheDocument();
  expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByLabelText("Email")).toHaveFocus();
  expect(mockLogin).not.toHaveBeenCalled();
});

test("a refused login shows the server's message in an alert", async () => {
  mockLogin.mockRejectedValue(new ApiError(401, "Incorrect email or password."));
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "siti@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong-pass" } });
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password.");
  expect(mockLogin).toHaveBeenCalledWith("siti@example.com", "wrong-pass");
  expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled();
});
