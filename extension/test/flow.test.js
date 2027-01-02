import { jest } from "@jest/globals";

import { collectPage } from "../src/collect.js";
import { PageUnreadable, findSaved, pageText, readPage, saveAndMatch } from "../src/flow.js";

const fields = { title: "Dev", company: "Kedai", location: "KL", url: "https://x.my/job/1", description: "Build APIs" };

function mockApi() {
  return {
    createJob: jest.fn(async () => ({ id: 11 })),
    createMatch: jest.fn(async () => ({ id: 22, total_score: 72 })),
    createApplication: jest.fn(async () => ({ id: 33 })),
  };
}

test("saveAndMatch saves the job, matches it, then tracks it, passing each ID on", async () => {
  const api = mockApi();
  await expect(saveAndMatch(api, { fields, resumeId: 4 })).resolves.toEqual({ matchId: 22, score: 72, applicationId: 33 });
  expect(api.createJob).toHaveBeenCalledWith(fields);
  expect(api.createMatch).toHaveBeenCalledWith(4, 11);
  expect(api.createApplication).toHaveBeenCalledWith(22);
  const order = [api.createJob, api.createMatch, api.createApplication].map((fn) => fn.mock.invocationCallOrder[0]);
  expect(order).toEqual([...order].sort((a, b) => a - b));
});

test("when the match fails, nothing is tracked and the error passes through", async () => {
  const api = mockApi();
  api.createMatch.mockRejectedValue(new Error("Resume not found."));
  await expect(saveAndMatch(api, { fields, resumeId: 4 })).rejects.toThrow("Resume not found.");
  expect(api.createApplication).not.toHaveBeenCalled();
});

test("findSaved finds the job saved at the same link, ignoring the #fragment", () => {
  const applications = [
    { id: 1, job: { url: null } },
    { id: 2, job: { url: "https://x.my/job/1" } },
  ];
  expect(findSaved(applications, ["https://x.my/job/1#apply"]).id).toBe(2);
  expect(findSaved(applications, ["", "https://x.my/job/2"])).toBeNull();
  expect(findSaved([{ id: 3, job: { url: "https://x.my/job/9#top" } }], ["https://x.my/job/9"]).id).toBe(3);
});

test("readPage runs collectPage in the clicked tab and returns what it read", async () => {
  const page = { url: "https://x.my/job/1", blocks: [], selection: "", text: "Job" };
  const executeScript = jest.fn(async () => [{ result: page }]);
  await expect(readPage({ scripting: { executeScript } }, 7)).resolves.toBe(page);
  expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 7 }, func: collectPage });
});

test("readPage rejects with PageUnreadable when Chrome refuses the page or returns nothing", async () => {
  const refused = { scripting: { executeScript: async () => Promise.reject(new Error("Cannot access a chrome:// URL")) } };
  await expect(readPage(refused, 7)).rejects.toBeInstanceOf(PageUnreadable);
  const empty = { scripting: { executeScript: async () => [{ result: undefined }] } };
  await expect(readPage(empty, 7)).rejects.toBeInstanceOf(PageUnreadable);
});

test("pageText prefers the selected text", () => {
  expect(pageText({ selection: "Chosen", text: "Whole page" })).toBe("Chosen");
  expect(pageText({ selection: "", text: "Whole page" })).toBe("Whole page");
});

test("readPage rejects with PageUnreadable when the tab has no text at all, like the PDF viewer", async () => {
  const blank = { url: "https://x.my/cv.pdf", blocks: [], selection: "", text: "" };
  const chromeApi = { scripting: { executeScript: async () => [{ result: blank }] } };
  await expect(readPage(chromeApi, 7)).rejects.toBeInstanceOf(PageUnreadable);
});
