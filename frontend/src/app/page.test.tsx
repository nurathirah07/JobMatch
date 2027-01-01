import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";

import Home from "./page";

const mockPush = jest.fn();
const mockLogin = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@/lib/auth", () => ({
  useAuth: () => ({ login: mockLogin }),
}));

const ENV = { ...process.env };

beforeEach(() => {
  jest.clearAllMocks();
  process.env = { ...ENV };
  delete process.env.NEXT_PUBLIC_DEMO_EMAIL;
  delete process.env.NEXT_PUBLIC_DEMO_PASSWORD;
});

afterAll(() => {
  process.env = ENV;
});

function withDemo() {
  process.env.NEXT_PUBLIC_DEMO_EMAIL = "demo@jobmatch.example";
  process.env.NEXT_PUBLIC_DEMO_PASSWORD = "demo-password-2027";
}

test("the landing page names what JobMatch does and links to sign up and log in", () => {
  render(<Home />);
  expect(
    screen.getByRole("heading", { level: 1, name: "See how well your resume fits the job, before you apply" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/scores your resume against a job post from 0 to 100/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Create account" })).toHaveAttribute("href", "/register");
  const logIns = screen.getAllByRole("link", { name: "Log in" });
  expect(logIns.length).toBeGreaterThan(0);
  for (const link of logIns) expect(link).toHaveAttribute("href", "/login");
});

test("the sample result shows a score and missing skills", () => {
  render(<Home />);
  const sample = screen.getByRole("region", { name: "Sample result" });
  expect(within(sample).getByText("Junior Backend Developer")).toBeInTheDocument();
  expect(within(sample).getByLabelText("Match score: 72 out of 100")).toBeInTheDocument();
  expect(within(sample).getByText("Docker")).toBeInTheDocument();
  expect(within(sample).getByText("Kubernetes")).toBeInTheDocument();
});

test("the demo button is hidden without demo settings", () => {
  render(<Home />);
  expect(screen.queryByRole("button", { name: "Try the demo account" })).not.toBeInTheDocument();
});

test("the demo button logs in and opens the dashboard", async () => {
  withDemo();
  mockLogin.mockResolvedValue(undefined);
  render(<Home />);
  fireEvent.click(screen.getByRole("button", { name: "Try the demo account" }));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/dashboard"));
  expect(mockLogin).toHaveBeenCalledWith("demo@jobmatch.example", "demo-password-2027");
});

test("a failed demo login shows why", async () => {
  withDemo();
  mockLogin.mockRejectedValue(new ApiError(0, "Cannot reach the server. Check your connection and try again."));
  render(<Home />);
  fireEvent.click(screen.getByRole("button", { name: "Try the demo account" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Cannot reach the server.");
  // Like every other form, the reason comes before the action it is about.
  expect(alert.compareDocumentPosition(screen.getByRole("button", { name: "Try the demo account" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
});

test("the demo button says the demo account is shared", () => {
  withDemo();
  render(<Home />);
  expect(screen.getByText("The demo account is shared: anything you add there, such as a resume, can be seen by other visitors.")).toBeInTheDocument();
});
