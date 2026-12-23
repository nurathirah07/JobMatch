import { act, render, screen } from "@testing-library/react";

import { WakingNotice } from "@/components/WakingNotice";
import { apiFetch } from "@/lib/api";
import { login } from "@/lib/endpoints";

const NOTICE = "Waking the server… The first request after a quiet spell can take up to a minute.";

const fetchMock = jest.fn();
const okAfter = (ms: number, body: unknown = {}) =>
  new Promise((resolve) => setTimeout(() => resolve({ ok: true, status: 200, json: async () => body }), ms));

beforeEach(() => {
  jest.useFakeTimers();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  jest.useRealTimers();
});

test("shows the notice while a request is slow and hides it after", async () => {
  fetchMock.mockImplementation(() => okAfter(5000));
  render(<WakingNotice />);
  expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();

  let request: Promise<unknown> = Promise.resolve();
  act(() => {
    request = apiFetch("/me");
  });
  await act(() => jest.advanceTimersByTimeAsync(3000));
  expect(screen.getByRole("status")).toHaveTextContent(NOTICE);

  await act(async () => {
    await jest.advanceTimersByTimeAsync(2000);
    await request;
  });
  expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
});

test("shows the notice during a slow login request", async () => {
  fetchMock.mockImplementation(() => okAfter(4000, { access_token: "abc" }));
  render(<WakingNotice />);

  let request: Promise<unknown> = Promise.resolve();
  act(() => {
    request = login("aina@example.com", "correct horse battery");
  });
  await act(() => jest.advanceTimersByTimeAsync(3000));
  expect(screen.getByRole("status")).toHaveTextContent(NOTICE);

  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
    await request;
  });
  expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
});
