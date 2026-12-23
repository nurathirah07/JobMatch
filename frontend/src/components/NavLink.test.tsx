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

test.each([
  ["/match/new", "page"],
  ["/match/5", "page"],
  ["/match-archive", null],
])("on %s the New match link, which owns the /match section, has aria-current %s", (path, expected) => {
  mockPath = path;
  render(
    <NavLink href="/match/new" section="/match">
      New match
    </NavLink>,
  );
  const link = screen.getByRole("link", { name: "New match" });
  if (expected) expect(link).toHaveAttribute("aria-current", expected);
  else expect(link).not.toHaveAttribute("aria-current");
});

test.each([
  ["/tracker", "page"],
  ["/applications/3", "page"],
  ["/applications-archive", null],
  ["/resumes", null],
])("on %s the Tracker link, which owns the /applications section, has aria-current %s", (path, expected) => {
  mockPath = path;
  render(
    <NavLink href="/tracker" section="/applications">
      Tracker
    </NavLink>,
  );
  const link = screen.getByRole("link", { name: "Tracker" });
  if (expected) expect(link).toHaveAttribute("aria-current", expected);
  else expect(link).not.toHaveAttribute("aria-current");
});
