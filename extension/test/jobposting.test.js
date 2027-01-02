import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { collectPage } from "../src/collect.js";
import { MAX_DESCRIPTION, MAX_FIELD, MAX_PAGE_TEXT, htmlToText, readJobPosting } from "../src/jobposting.js";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

/** Puts a fixture page in the test document, with its scripts left unrun. */
function load(name) {
  const parsed = new DOMParser().parseFromString(readFileSync(join(fixtures, name), "utf8"), "text/html");
  document.replaceChild(document.importNode(parsed.documentElement, true), document.documentElement);
}

test("a page with one JobPosting gives its fields", () => {
  load("posting.html");
  const page = collectPage();
  expect(readJobPosting(page.blocks, page.url)).toEqual({
    title: "Junior Backend Developer",
    company: "Kedai Data Sdn Bhd",
    location: "Kuala Lumpur, Wilayah Persekutuan, MY",
    url: "https://careers.example.my/jobs/42",
    description: "Build REST APIs in Python and FastAPI.\nPostgreSQL\nDocker",
  });
});

test("several blocks: broken JSON and other types are skipped, and the @graph posting is read", () => {
  load("several-blocks.html");
  const page = collectPage();
  expect(page.blocks).toHaveLength(3);
  expect(readJobPosting(page.blocks, "https://jobs.example.my/intern/7")).toEqual({
    title: "Data Analyst Intern",
    company: "Teh Tarik Analytics",
    location: "Penang, Malaysia, Kuala Lumpur",
    url: "https://jobs.example.my/intern/7",
    description: "About the role\nClean data & build dashboards.",
  });
});

test("a page without a JobPosting gives null, and its text leaves out menus, headers, footers and scripts", () => {
  load("no-posting.html");
  const page = collectPage();
  expect(readJobPosting(page.blocks, page.url)).toBeNull();
  expect(page.text).toBe(
    "Frontend Developer\nPasar Digital Sdn Bhd · Cyberjaya\nYou will build React screens for our market app.\nReact\nTypeScript",
  );
  expect(page.selection).toBe("");
  expect(page.url).toBe(window.location.href);
});

test("the selected text is collected", () => {
  load("no-posting.html");
  window.getSelection().selectAllChildren(document.querySelectorAll("article p")[1]);
  expect(collectPage().selection).toBe("You will build React screens for our market app.");
});

test("markup in a field stays text, and a description's script is left out", () => {
  const block = JSON.stringify({
    "@type": "JobPosting",
    title: "<img src=x onerror=alert(1)>",
    description: "<p>Hi</p><script>document.title = 'x'</script>",
  });
  const fields = readJobPosting([block], "https://x.my/1");
  expect(fields.title).toBe("<img src=x onerror=alert(1)>");
  expect(fields.description).toBe("Hi");
});

test("a posting with neither a title nor a description is skipped for the next one", () => {
  const blocks = [
    JSON.stringify({ "@type": "JobPosting", hiringOrganization: "First" }),
    JSON.stringify({ "@type": "JobPosting", title: "Second" }),
  ];
  expect(readJobPosting(blocks, "https://x.my/1").title).toBe("Second");
});

test("fields are cut to what a job can hold", () => {
  const block = JSON.stringify({
    "@type": "JobPosting",
    title: "t".repeat(300),
    hiringOrganization: { name: "c".repeat(300) },
    url: "https://x.my/" + "u".repeat(600),
    description: "d".repeat(30000),
  });
  const fields = readJobPosting([block], "https://x.my/page");
  expect(fields.title).toHaveLength(MAX_FIELD);
  expect(fields.company).toHaveLength(MAX_FIELD);
  expect(fields.description).toHaveLength(MAX_DESCRIPTION);
  expect(fields.url).toBe("");
});

test("a very long page is cut to 50,000 characters", () => {
  document.body.innerHTML = `<p>${"word ".repeat(15000)}</p>`;
  expect(collectPage().text).toHaveLength(MAX_PAGE_TEXT);
});

test("htmlToText puts each block on its own line", () => {
  expect(htmlToText("<div>One</div><div>Two<br>Three</div>  <p>  Four   five </p>")).toBe("One\nTwo\nThree\nFour five");
});

test("a very long selection is cut to 50,000 characters", () => {
  document.body.innerHTML = `<p>${"word ".repeat(15000)}</p>`;
  window.getSelection().selectAllChildren(document.querySelector("p"));
  expect(collectPage().selection).toHaveLength(MAX_PAGE_TEXT);
});
