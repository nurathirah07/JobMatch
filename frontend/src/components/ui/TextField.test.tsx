import { render, screen } from "@testing-library/react";
import { TextField } from "./TextField";

test("label is linked to the input", () => {
  render(<TextField label="Email" name="email" />);
  expect(screen.getByLabelText("Email")).toHaveAttribute("name", "email");
});

test("error is marked and described", () => {
  render(<TextField label="Email" name="email" error="Enter a valid email address." />);
  const input = screen.getByLabelText("Email");
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(input).toHaveAccessibleDescription("Enter a valid email address.");
});
