import { groupByStage, moveTo, stageFromDrop } from "./board";
import { application } from "./fixtures";

test("groupByStage puts every card in its column, newest first", () => {
  const apps = [
    application(1, "saved", "2027-01-10T08:00:00Z"),
    application(2, "applied", "2027-01-09T08:00:00Z"),
    application(3, "saved", "2027-01-11T08:00:00Z"),
    application(4, "saved", "2027-01-11T08:00:00Z"),
  ];
  const columns = groupByStage(apps);
  expect(Object.keys(columns)).toEqual(["saved", "applied", "interview", "offer", "rejected"]);
  expect(columns.saved.map((app) => app.id)).toEqual([4, 3, 1]);
  expect(columns.applied.map((app) => app.id)).toEqual([2]);
  expect(columns.interview).toEqual([]);
});

test("moveTo changes only that card", () => {
  const apps = [application(1, "saved", "2027-01-10T08:00:00Z"), application(2, "applied", "2027-01-09T08:00:00Z")];
  const moved = moveTo(apps, 1, "interview", "2027-01-12T08:00:00Z");
  expect(moved).not.toBe(apps);
  expect(moved[0]).toMatchObject({ id: 1, stage: "interview", updated_at: "2027-01-12T08:00:00Z" });
  expect(moved[1]).toBe(apps[1]);
  expect(apps[0].stage).toBe("saved");
});

test("stageFromDrop", () => {
  expect(stageFromDrop("interview")).toBe("interview");
  expect(stageFromDrop("application-4")).toBeNull();
  expect(stageFromDrop(4)).toBeNull();
  expect(stageFromDrop(undefined)).toBeNull();
});
