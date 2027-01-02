import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { deleteMe, exportApplications, updateMe } from "@/lib/endpoints";
import type { User } from "@/lib/types";

import { Settings } from "./Settings";

const USER: User = {
  id: 7,
  name: "Siti Aminah",
  email: "siti@example.com",
  target_role: "Junior Developer",
  key_skills: ["Python", "SQL"],
  created_at: "2026-12-01T08:00:00Z",
};

const mockUpdateUser = jest.fn();
const mockLogout = jest.fn();

jest.mock("@/lib/endpoints", () => ({ updateMe: jest.fn(), deleteMe: jest.fn(), exportApplications: jest.fn() }));
jest.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: USER, updateUser: mockUpdateUser, logout: mockLogout }),
}));

const mockUpdateMe = updateMe as jest.MockedFunction<typeof updateMe>;
const mockDeleteMe = deleteMe as jest.MockedFunction<typeof deleteMe>;
const mockExport = exportApplications as jest.MockedFunction<typeof exportApplications>;

const profile = () => screen.getByRole("region", { name: "Profile" });
const danger = () => screen.getByRole("region", { name: "Delete account" });

beforeEach(() => {
  jest.clearAllMocks();
});

test("the profile form starts with the saved profile", () => {
  render(<Settings />);
  expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
  expect(within(profile()).getByLabelText("Name")).toHaveValue("Siti Aminah");
  expect(within(profile()).getByLabelText("Target role")).toHaveValue("Junior Developer");
  expect(within(profile()).getByLabelText("Key skills")).toHaveValue("Python, SQL");
  expect(within(profile()).getByText("Separate skills with commas.")).toBeInTheDocument();
});

test("saving sends the split, trimmed skills and says the profile is saved", async () => {
  const saved = { ...USER, name: "Siti", target_role: null, key_skills: ["Python", "Docker"] };
  mockUpdateMe.mockResolvedValue(saved);
  render(<Settings />);
  fireEvent.change(within(profile()).getByLabelText("Name"), { target: { value: "  Siti " } });
  fireEvent.change(within(profile()).getByLabelText("Target role"), { target: { value: "  " } });
  fireEvent.change(within(profile()).getByLabelText("Key skills"), { target: { value: " Python ,, Docker , " } });
  fireEvent.click(screen.getByRole("button", { name: "Save profile" }));

  expect(await screen.findByText("Profile saved.")).toBeInTheDocument();
  expect(mockUpdateMe).toHaveBeenCalledWith({ name: "Siti", target_role: null, key_skills: ["Python", "Docker"] });
  expect(mockUpdateUser).toHaveBeenCalledWith(saved);
});

test("an empty name is caught before sending", () => {
  render(<Settings />);
  fireEvent.change(within(profile()).getByLabelText("Name"), { target: { value: " " } });
  fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
  expect(within(profile()).getByText("Enter your name.")).toBeInTheDocument();
  expect(within(profile()).getByLabelText("Name")).toHaveFocus();
  expect(mockUpdateMe).not.toHaveBeenCalled();
});

test("a server field error shows under its field", async () => {
  mockUpdateMe.mockRejectedValue(new ApiError(422, "Check the highlighted fields.", { key_skills: "List up to 30 skills." }));
  render(<Settings />);
  fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
  expect(await within(profile()).findByText("List up to 30 skills.")).toBeInTheDocument();
  expect(within(profile()).getByLabelText("Key skills")).toHaveAttribute("aria-invalid", "true");
  expect(screen.queryByText("Profile saved.")).not.toBeInTheDocument();
});

test("the privacy note says what goes to Gemini", () => {
  render(<Settings />);
  expect(within(screen.getByRole("region", { name: "Privacy" })).getByText(/It never sends your name, email or contact details\./)).toBeInTheDocument();
});

test("the delete button waits for the account's email, in any case", () => {
  render(<Settings />);
  const button = within(danger()).getByRole("button", { name: "Delete my account" });
  const field = within(danger()).getByLabelText("Type your email to confirm");
  expect(button).toBeDisabled();
  fireEvent.change(field, { target: { value: "siti@example" } });
  expect(button).toBeDisabled();
  fireEvent.change(field, { target: { value: "  SITI@example.com " } });
  expect(button).toBeEnabled();
});

test("deleting the account logs out and goes to the landing page", async () => {
  mockDeleteMe.mockResolvedValue(undefined);
  render(<Settings />);
  fireEvent.change(within(danger()).getByLabelText("Type your email to confirm"), { target: { value: "siti@example.com" } });
  fireEvent.click(within(danger()).getByRole("button", { name: "Delete my account" }));
  await waitFor(() => expect(mockLogout).toHaveBeenCalledWith("/"));
  expect(mockDeleteMe).toHaveBeenCalledTimes(1);
});

test("the demo account's refusal shows in an alert", async () => {
  mockDeleteMe.mockRejectedValue(new ApiError(403, "The demo account cannot be deleted."));
  render(<Settings />);
  fireEvent.change(within(danger()).getByLabelText("Type your email to confirm"), { target: { value: "siti@example.com" } });
  fireEvent.click(within(danger()).getByRole("button", { name: "Delete my account" }));
  expect(await within(danger()).findByRole("alert")).toHaveTextContent("The demo account cannot be deleted.");
  expect(mockLogout).not.toHaveBeenCalled();
  expect(within(danger()).getByRole("button", { name: "Delete my account" })).toBeEnabled();
});

const exportSection = () => screen.getByRole("region", { name: "Export" });

test("the export section sits between Profile and Privacy", () => {
  render(<Settings />);
  const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
  expect(headings).toEqual(["Profile", "Export", "Privacy", "Delete account"]);
  expect(
    within(exportSection()).getByText("Download every application as a CSV file you can open in Excel or Google Sheets."),
  ).toBeInTheDocument();
});

test("Download CSV saves the file under the name the server gives", async () => {
  const blob = new Blob(["Company\n"], { type: "text/csv" });
  mockExport.mockResolvedValue({ blob, filename: "jobmatch-applications-2027-01-11.csv" });
  const createObjectURL = jest.fn(() => "blob:jobmatch-export");
  const revokeObjectURL = jest.fn();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  const clicked: HTMLAnchorElement[] = [];
  const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this);
  });

  render(<Settings />);
  const button = within(exportSection()).getByRole("button", { name: "Download CSV" });
  fireEvent.click(button);

  await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:jobmatch-export"));
  expect(createObjectURL).toHaveBeenCalledWith(blob);
  expect(clicked).toHaveLength(1);
  expect(clicked[0].download).toBe("jobmatch-applications-2027-01-11.csv");
  expect(clicked[0].href).toBe("blob:jobmatch-export");
  expect(document.querySelector("a[download]")).toBeNull();
  expect(button).toBeEnabled();
  click.mockRestore();
});

test("a failed download shows its message and lets you try again", async () => {
  mockExport.mockRejectedValue(new ApiError(500, "Something went wrong. Please try again."));
  render(<Settings />);
  const button = within(exportSection()).getByRole("button", { name: "Download CSV" });
  fireEvent.click(button);

  expect(await within(exportSection()).findByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");
  expect(button).toBeEnabled();
});
