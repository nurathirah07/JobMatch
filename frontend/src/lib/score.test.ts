import { percent, weights } from "./score";

test("percent rounds half up to a whole number", () => {
  expect(percent(0.6667)).toBe(67);
  expect(percent(0.305)).toBe(31);
  expect(percent(1)).toBe(100);
  expect(percent(0)).toBe(0);
});

test("weights follow the formula, and drop skills when the job names none", () => {
  expect(weights(true)).toEqual({ skills: 60, similarity: 30, sections: 10 });
  expect(weights(false)).toEqual({ skills: 0, similarity: 75, sections: 25 });
});
