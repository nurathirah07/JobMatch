import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { deleteResume, listResumes } from "@/lib/endpoints";
import type { Resume } from "@/lib/types";

import ResumesPage from "./page";

jest.mock("@/lib/endpoints", () => ({
  listResumes: jest.fn(),
  deleteResume: jest.fn(),
  updateResume: jest.fn(),
  uploadResume: jest.fn(),
}));

const mockListResumes = listResumes as jest.MockedFunction<typeof listResumes>;
const mockDeleteResume = deleteResume as jest.MockedFunction<typeof deleteResume>;

function resume(id: number, label: string, isDefault: boolean): Resume {
  return { id, label, file_name: `${label}.pdf`, sections: {}, skills: [], is_default: isDefault, uploaded_at: "2026-12-22T08:00:00Z" };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(window, "confirm").mockReturnValue(true);
});

test("deleting the default resume shows the one the server made default", async () => {
  mockListResumes
    .mockResolvedValueOnce([resume(1, "CV A", true), resume(2, "CV B", false), resume(3, "CV C", false)])
    .mockResolvedValueOnce([resume(2, "CV B", false), resume(3, "CV C", true)]);
  mockDeleteResume.mockResolvedValue(undefined);
  render(<ResumesPage />);

  fireEvent.click(await screen.findByRole("button", { name: "Delete CV A" }));

  await waitFor(() => expect(screen.queryByRole("link", { name: "CV A" })).not.toBeInTheDocument());
  expect(mockDeleteResume).toHaveBeenCalledWith(1);
  expect(await screen.findByText("Default")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Set CV C as default" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Set CV B as default" })).toBeInTheDocument();
});
