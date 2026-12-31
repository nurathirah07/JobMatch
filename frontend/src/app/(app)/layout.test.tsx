import { render, screen } from "@testing-library/react";

import AppLayout from "./layout";

const mockReplace = jest.fn();
let mockStatus: "loading" | "authenticated" | "anonymous" = "loading";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => "/resumes",
}));
jest.mock("@/lib/auth", () => ({
  useAuth: () => ({ status: mockStatus, user: null, logout: jest.fn(), signedOutTo: "/login" }),
}));

function renderLayout() {
  return render(
    <AppLayout>
      <p>Page content</p>
    </AppLayout>,
  );
}

beforeEach(() => mockReplace.mockClear());

test("renders the page hidden while the login check runs, so Next.js can prerender it", () => {
  mockStatus = "loading";
  renderLayout();
  expect(screen.getByRole("status")).toHaveTextContent("Loading…");
  expect(screen.getByText("Page content")).not.toBeVisible();
});

test("shows the page once the user is logged in", () => {
  mockStatus = "authenticated";
  renderLayout();
  expect(screen.getByText("Page content")).toBeVisible();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

test("sends an anonymous visitor to the login page without showing the page", () => {
  mockStatus = "anonymous";
  renderLayout();
  expect(mockReplace).toHaveBeenCalledWith("/login");
  expect(screen.getByText("Page content")).not.toBeVisible();
});
