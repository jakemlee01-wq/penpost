/** Part 2: data for the team view (teams, cast, plain-language lines, handoffs, owner steps). */
import { describe, expect, it } from "vitest";
import { advance, approveIntake, createProject, projectView, startSolve } from "../worker/src/engine";
import type { Env } from "../worker/src/env";
import { modelConfig } from "../worker/src/models";
import { buildCast, needsMoreTeams, resolveTeams, slugify } from "../worker/src/team";
import { harness, INTAKE, PLAN, toAwaitingStart } from "./harness";

const A = modelConfig({} as Env, "A");
const B = modelConfig({} as Env, "B");
let n = 0;
const id = () => `c${++n}`;

describe("teams and cast (pure)", () => {
  it("normalises team names and puts teamless model steps on the first team", () => {
    expect(slugify("Sales & Marketing")).toBe("sales-and-marketing");
    const r = resolveTeams([{ name: "Research", purpose: "find facts" }, { name: "Unused" }], [
      { bucket: "model", team: "Research" },
      { bucket: "user", team: "Research" },
      { bucket: "model", team: "Sales & Marketing" },
      { bucket: "model" },
    ]);
    expect(r.teams.map((t) => [t.slug, t.ord])).toEqual([["research", 0], ["sales-and-marketing", 1]]);
    expect(r.stepTeams).toEqual(["research", null, "sales-and-marketing", "research"]);
  });

  it("requires two teams for multi-step jobs only", () => {
    expect(needsMoreTeams(["a", "a"], ["model", "model"])).toBe(true);
    expect(needsMoreTeams(["a", "b"], ["model", "model"])).toBe(false);
    expect(needsMoreTeams(["a", null], ["model", "user"])).toBe(false); // one model step
  });

  it("a one-step job gets one maker and the reviewer, no lead", () => {
    const teams = [{ slug: "writing", name: "Writing", purpose: null, ord: 0 }];
    const cast = buildCast(teams, [{ idx: 1, bucket: "model", team: "writing", maker: A }], A, id);
    expect(cast.map((c) => [c.name, c.role, c.team, c.model])).toEqual([
      ["Ada", "maker", "writing", A.model],
      ["Quinn", "reviewer", null, null],
    ]);
  });

  it("a multi-step job gets a lead, a maker per team and model, and one reviewer with no team", () => {
    const teams = [
      { slug: "research", name: "Research", purpose: null, ord: 0 },
      { slug: "sales", name: "Sales", purpose: null, ord: 1 },
    ];
    const cast = buildCast(
      teams,
      [
        { idx: 1, bucket: "model", team: "research", maker: B },
        { idx: 2, bucket: "model", team: "sales", maker: A },
        { idx: 3, bucket: "model", team: "research", maker: B },
        { idx: 4, bucket: "user", team: null, maker: A },
      ],
      A,
      id,
    );
    expect(cast.map((c) => [c.name, c.role, c.team, c.model])).toEqual([
      ["Morgan", "lead", null, A.model],
      ["Ada", "maker", "research", B.model],
      ["Ben", "maker", "sales", A.model],
      ["Quinn", "reviewer", null, null],
    ]);
  });
});

describe("team view data from a full run", () => {
  const twoTeamPlan = {
    teams: [{ name: "Technology", purpose: "code" }, { name: "Writing", purpose: "docs" }],
    steps: PLAN.steps,
  };

  async function fullRun() {
    const h = harness({
      intake: [INTAKE],
      plan: [twoTeamPlan],
      review: [{ approved: true }],
      make: [
        { artifact: "code", notes: "", needs_human: null, owner_steps: [{ title: "Run the script on your files", detail: "python dedupe.py in.csv" }] },
        { artifact: "readme v1", notes: "", needs_human: null, owner_steps: [] },
        { artifact: "readme v2", notes: "", needs_human: null, owner_steps: ["Publish the README"] },
      ],
      check: [{ pass: true, evidence: "e" }, { pass: false, evidence: "e", notes: "add an example" }, { pass: true, evidence: "e" }],
      final: [{ results: INTAKE.acceptance.map((c) => ({ check: c, pass: true })), summary: "done" }],
    });
    const pid = await toAwaitingStart(h);
    await startSolve(h.d, pid, true);
    for (let i = 0; i < 10 && (await projectView(h.d, pid)).status !== "done"; i++) await advance(h.d, pid);
    return { h, v: await projectView(h.d, pid) };
  }

  it("stores teams, the cast and each step's team and people", async () => {
    const { v } = await fullRun();
    expect(v.status).toBe("done");
    expect(v.teams.map((t) => t.name)).toEqual(["Technology", "Writing"]);
    expect(v.characters.map((c) => [c.name, c.role, c.team])).toEqual([
      ["Morgan", "lead", null],
      ["Ada", "maker", "technology"],
      ["Ben", "maker", "writing"],
      ["Quinn", "reviewer", null],
    ]);
    expect(v.steps.map((s) => [s.idx, s.team, s.makerName, s.checkerName])).toEqual([
      [1, "technology", "Ada", "Quinn"],
      [2, null, null, null], // the person's own step
      [3, "writing", "Ben", "Quinn"],
    ]);
  });

  it("gives every event a plain-language line, and calls their character", async () => {
    const { v } = await fullRun();
    for (const e of v.events) expect(e.now, `${e.action} #${e.id}`).toBeTruthy();
    const makes = v.events.filter((e) => e.action === "make");
    expect(makes.map((e) => e.characterName)).toEqual(["Ada", "Ben", "Ben"]);
    expect(makes[0].now).toBe("Ada on the Technology team is writing step 1 (Write the script)");
    expect(makes[2].now).toMatch(/^Ben on the Writing team is redoing step 3 .* using the review notes$/);
    expect(makes[0].next).toBe("Then Quinn reviews it");
    const checks = v.events.filter((e) => e.action === "check");
    expect(checks.every((e) => e.characterName === "Quinn")).toBe(true);
    // The reviewer is always the model that did not make the step.
    for (const c of checks) {
      const make = makes.filter((m) => m.stepIdx === c.stepIdx)[0];
      expect(c.model).not.toBe(make.model);
    }
    expect(v.events.find((e) => e.action === "plan")!.characterName).toBe("Morgan");
    expect(v.events.find((e) => e.action === "teams")!.now).toBe("Morgan split the work across 2 teams: Technology (Ada), Writing (Ben)");
    const idle = v.events.find((e) => e.action === "queue_empty" && e.waitingOn);
    expect(idle?.waitingOn).toBe("step 1 to be written");
  });

  it("records every handoff explicitly", async () => {
    const { v } = await fullRun();
    const hand = v.events.filter((e) => e.action === "handoff").map((e) => [e.stepIdx, e.handoffFrom, e.handoffTo, e.handedOver]);
    expect(hand).toEqual([
      [1, "technology", "reviewer", "Step 1 draft: Write the script"],
      [1, "reviewer", "writing", "Approved step 1: Write the script"], // step 3 (Writing) builds on it
      [3, "writing", "reviewer", "Step 3 draft: Write the README"],
      [3, "reviewer", "writing", "Step 3 with review notes"],
      [3, "writing", "reviewer", "Step 3 draft: Write the README"],
      [3, "reviewer", "final", "Approved step 3: Write the README"],
      [null, "reviewer", "owner", "Finished work and summary, plus 3 steps only you can do"],
    ]);
    expect(v.events.find((e) => e.handoffTo === "owner")!.now).toBe("Quinn signed off and handed the finished work to you");
  });

  it("stores owner steps as first-class items, from the plan and from the work", async () => {
    const { v } = await fullRun();
    expect(v.ownerSteps.map((o) => [o.source, o.stepIdx, o.title])).toEqual([
      ["plan", 2, "Create a GitHub repo"],
      ["work", 1, "Run the script on your files"],
      ["work", 3, "Publish the README"], // only the accepted version's items are kept
    ]);
  });

  it("writes a call's event when it starts, so the feed can show work in progress", async () => {
    let seen: { outcome: string; now_line: string } | null = null;
    const h = harness({
      intake: [
        async () => {
          seen = await h.env.DB.prepare("SELECT outcome, now_line FROM events WHERE action = 'intake'").first();
          return INTAKE;
        },
      ],
    });
    const pid = await createProject(h.d, "x");
    await advance(h.d, pid);
    expect(seen).toEqual({ outcome: "running", now_line: "Reading your request and drafting the brief" });
    expect((await projectView(h.d, pid)).events.find((e) => e.action === "intake")!.outcome).toBe("ok");
  });

  it("sends a multi-step plan with a single team back without paying for a review", async () => {
    const oneTeam = { teams: [{ name: "Writing" }], steps: PLAN.steps.map((s) => ({ ...s, team: "Writing" })) };
    const h = harness({ intake: [INTAKE], plan: [oneTeam, twoTeamPlanFor()], review: [{ approved: true }] });
    const pid = await createProject(h.d, "x");
    await advance(h.d, pid);
    await approveIntake(h.d, pid);
    await advance(h.d, pid);
    const v = await projectView(h.d, pid);
    expect(v.status).toBe("planning");
    expect(h.calls.filter((c) => c.action === "review")).toHaveLength(0);
    expect(v.events.at(-1)!.now).toMatch(/needs at least two teams/);
    await advance(h.d, pid);
    expect(h.calls.filter((c) => c.action === "plan")[1].call.prompt).toMatch(/at least two teams/);
  });

  it("a one-step job shows one team and one maker", async () => {
    const h = harness({ intake: [INTAKE], plan: [{ teams: [{ name: "Writing" }], steps: [{ ...PLAN.steps[2], depends_on: [] }] }], review: [{ approved: true }] });
    const pid = await toAwaitingStart(h);
    const v = await projectView(h.d, pid);
    expect(v.teams.map((t) => t.name)).toEqual(["Writing"]);
    expect(v.characters.map((c) => c.role)).toEqual(["maker", "reviewer"]);
    expect(v.events.find((e) => e.action === "teams")!.now).toBe("Ada on the Writing team will do this job");
  });
});

function twoTeamPlanFor() {
  return { teams: [{ name: "Technology" }, { name: "Writing" }], steps: PLAN.steps };
}
