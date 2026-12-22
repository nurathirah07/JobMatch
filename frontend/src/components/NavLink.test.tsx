import { render, screen } from "@testing-library/react";

import { NavLink } from "./NavLink";

let mockPath = "/resumes";

jest.mock("next/navigation", () => ({
  usePathname: () => mockPath,
}));

test.each([
  ["/resumes", "page"],
  ["/resumes/12", "page"],
  ["/resumes-archive", null],
  ["/match/new", null],
])("on %s the My Resumes link has aria-current %s", (path, expected) => {
  mockPath = path;
  render(<NavLink href="/resumes">My Resumes</NavLink>);
  const link = screen.getByRole("link", { name: "My Resumes" });
  if (expected) expect(link).toHaveAttribute("aria-current", expected);
  else expect(link).not.toHaveAttribute("aria-current");
});
