import { fireEvent, render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { uploadResume } from "@/lib/endpoints";

import { ResumeUpload } from "./ResumeUpload";

jest.mock("@/lib/endpoints", () => ({ uploadResume: jest.fn() }));
const mockUpload = uploadResume as jest.MockedFunction<typeof uploadResume>;

const fileInput = () => screen.getByLabelText("Resume file (PDF or DOCX, up to 5 MB)");

beforeEach(() => {
  mockUpload.mockReset();
});

test("uploading with no file says to choose one and sends nothing", () => {
  render(<ResumeUpload onUploaded={jest.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Upload" }));

  expect(screen.getByText("Choose a PDF or DOCX file to upload.")).toBeInTheDocument();
  expect(fileInput()).toHaveAttribute("aria-invalid", "true");
  expect(fileInput()).toHaveFocus();
  expect(mockUpload).not.toHaveBeenCalled();
});

test("a file the server cannot read shows its message in an alert", async () => {
  const message = "We could not find readable text in this file. If it is a scanned image, upload a text-based PDF or a DOCX file.";
  mockUpload.mockRejectedValue(new ApiError(422, message));
  const onUploaded = jest.fn();
  render(<ResumeUpload onUploaded={onUploaded} />);
  fireEvent.change(fileInput(), { target: { files: [new File(["%PDF-1.4"], "scan.pdf", { type: "application/pdf" })] } });
  fireEvent.click(screen.getByRole("button", { name: "Upload" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(onUploaded).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Upload" })).toBeEnabled();
});
