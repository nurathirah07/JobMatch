import { render, screen } from "@testing-library/react";
import { Button } from "./Button";

test("loading button is disabled and busy", () => {
  render(<Button loading>Upload</Button>);
  const button = screen.getByRole("button", { name: "Upload" });
  expect(button).toBeDisabled();
  expect(button).toHaveAttribute("aria-busy", "true");
});
