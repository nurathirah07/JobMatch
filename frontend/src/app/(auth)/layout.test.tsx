import { render } from "@testing-library/react";

import AuthLayout from "./layout";

const mockReplace = jest.fn();
let mockStatus = "anonymous";

jest.mock("next/navigation", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("@/lib/auth", () => ({ useAuth: () => ({ status: mockStatus }) }));

beforeEach(() => {
  jest.clearAllMocks();
});

test("a logged-in visitor is sent to the dashboard", () => {
  mockStatus = "authenticated";
  render(
    <AuthLayout>
      <p>Form</p>
    </AuthLayout>,
  );
  expect(mockReplace).toHaveBeenCalledWith("/dashboard");
});

test("a visitor who is not logged in stays on the form", () => {
  mockStatus = "anonymous";
  render(
    <AuthLayout>
      <p>Form</p>
    </AuthLayout>,
  );
  expect(mockReplace).not.toHaveBeenCalled();
});
