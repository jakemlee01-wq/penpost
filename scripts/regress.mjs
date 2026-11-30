#!/usr/bin/env node
/**
 * Standing regression run: submits every case in tests/regression/cases.json to the live API,
 * approves the brief, starts the solve, waits for the result and reports per case:
 * pass or fail, cost against the estimate, time, failed checks and retries.
 *
 * This spends real model money (a few cents to about $0.50 for the whole set).
 *
 *   PENPOST_ACCESS_CODE=... npm run regress            # all cases
 *   PENPOST_ACCESS_CODE=... npm run regress -- plumbing # cases whose name contains "plumbing"
 *
 * Env: PENPOST_API_URL (default: the deployed Worker), PENPOST_ACCESS_CODE (required; sent as
 * Authorization: Bearer), REGRESS_TIMEOUT_MIN (default 20).
 * Writes a JSON and a Markdown report to regression-results/ and exits 1 if any case failed.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const API = (process.env.PENPOST_API_URL || "https://penpost-solver.jakemlee01.workers.dev").replace(/\/+$/, "");
const CODE = process.env.PENPOST_ACCESS_CODE;
const TIMEOUT_MS = Number(process.env.REGRESS_TIMEOUT_MIN || 20) * 60_000;
const POLL_MS = Number(process.env.REGRESS_POLL_SEC || 5) * 1000;
const STOPPED = new Set(["done", "escalated", "failed"]);

if (!CODE) {
  console.error("Set PENPOST_ACCESS_CODE to the site's access code.");
  process.exit(2);
}

const { cases } = JSON.parse(readFileSync(join(root, "tests/regression/cases.json"), "utf8"));
const filter = process.argv.slice(2).join(" ").trim();
const selected = cases.filter((c) => !filter || c.name.includes(filter));
if (!selected.length) {
  console.error(`No case matches "${filter}".`);
  process.exit(2);
}

async function api(path, body) {
  const res = await fetch(`${API}/api/projects${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${CODE}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path || "create"}: ${res.status} ${data.error ?? ""}`.trim());
  return data;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runCase(c) {
  const t0 = Date.now();
  const log = (msg) => console.log(`[${c.name}] ${msg}`);
  const { id } = await api("", { request: c.request });
  log(`created ${id}`);
  let view;
  let approved = false;
  let started = false;
  while (Date.now() - t0 < TIMEOUT_MS) {
    view = await api(`/${id}`);
    if (view.status === "awaiting_approval" && !approved) {
      await api(`/${id}/approve`, {});
      approved = true;
      log("brief approved");
    } else if (view.status === "awaiting_start" && !started) {
      await api(`/${id}/start`, { confirmed: true });
      started = true;
      log(`started (estimate $${view.estimate?.costLowUsd} to $${view.estimate?.costHighUsd})`);
    } else if (STOPPED.has(view.status)) {
      break;
    }
    await sleep(POLL_MS);
  }
  return summarize(c, view, Date.now() - t0);
}

function summarize(c, v, elapsedMs) {
  const exp = c.expect ?? {};
  const problems = [];
  if (v.status !== "done") problems.push(`ended as ${v.status}${v.escalation ? `: ${v.escalation}` : ""}`);

  const modelSteps = v.steps.filter((s) => s.bucket === "model");
  const work = modelSteps.map((s) => s.artifact ?? "").join("\n\n");
  const shown = [v.problem, v.solution, ...v.acceptance].join("\n");
  if (/^\s*(\*\*)?(maker|checker)(\*\*)?\s*:/im.test(shown)) problems.push("role labels in customer-facing text");
  if (exp.minModelSteps && modelSteps.length < exp.minModelSteps) problems.push(`only ${modelSteps.length} model step(s), expected at least ${exp.minModelSteps}`);
  if (exp.minTeams && v.teams.length < exp.minTeams) problems.push(`only ${v.teams.length} team(s), expected at least ${exp.minTeams}`);
  if (exp.minOwnerSteps && v.ownerSteps.length < exp.minOwnerSteps) problems.push(`only ${v.ownerSteps.length} owner step(s)`);
  if (v.status === "done") {
    for (const m of exp.mustMatch ?? []) if (!new RegExp(m.pattern, "i").test(work)) problems.push(`missing: ${m.why}`);
    for (const m of exp.mustNotMatch ?? []) {
      const hit = work.match(new RegExp(m.pattern, "i"));
      if (hit) problems.push(`found "${hit[0]}" (${m.why})`);
    }
  }

  const failedChecks = v.steps
    .filter((s) => s.rounds > 0)
    .map((s) => ({ step: s.idx, title: s.title, failedChecks: s.rounds, lastNotes: s.checkerNotes ?? "" }));
  const planRejections = v.events.filter((e) => e.action === "plan_verdict" && e.outcome === "fail").map((e) => e.note ?? "");
  const startedEv = v.events.find((e) => e.action === "start");
  const lastEv = v.events.at(-1);
  const solveMin = startedEv && lastEv ? ((lastEv.finishedAt ?? lastEv.startedAt) - startedEv.startedAt) / 60000 : null;
  const est = v.estimate;
  const previewUsd = v.events.filter((e) => !startedEv || e.startedAt < startedEv.startedAt).reduce((n, e) => n + e.costUsd, 0);
  const solveUsd = v.spentUsd - previewUsd;
  return {
    name: c.name,
    projectId: v.id,
    pass: problems.length === 0,
    status: v.status,
    problems,
    costUsd: round(v.spentUsd),
    previewUsd: round(previewUsd),
    solveUsd: round(solveUsd),
    estimate: est ? { low: est.costLowUsd, high: est.costHighUsd, minutesLow: est.minutesLow, minutesHigh: est.minutesHigh } : null,
    costVsEstimate: !est ? "no estimate" : solveUsd < est.costLowUsd ? "under" : solveUsd > est.costHighUsd ? "over" : "within",
    minutes: round(elapsedMs / 60000, 1),
    solveMinutes: solveMin == null ? null : round(solveMin, 1),
    modelSteps: modelSteps.length,
    teams: v.teams.map((t) => t.name),
    ownerSteps: v.ownerSteps.length,
    retries: v.events.filter((e) => e.outcome === "retry").length,
    modelCalls: v.events.filter((e) => e.model).length,
    failedChecks,
    planRejections,
  };
}

const round = (n, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

function markdown(results, startedAt) {
  const lines = [
    `# Regression run ${startedAt}`,
    "",
    `API: ${API}`,
    "",
    "| Case | Result | Cost (solve) | Estimate | vs. estimate | Time | Steps / teams | Failed checks | Retries |",
    "|---|---|---|---|---|---|---|---|---|",
    ...results.map((r) =>
      r.error
        ? `| ${r.name} | ERROR | | | | | | | |`
        : `| ${r.name} | ${r.pass ? "PASS" : "FAIL"} | $${r.costUsd.toFixed(3)} ($${r.solveUsd.toFixed(3)}) | ${r.estimate ? `$${r.estimate.low} to $${r.estimate.high}` : "none"} | ${r.costVsEstimate} | ${r.minutes} min | ${r.modelSteps} / ${r.teams.length} | ${r.failedChecks.reduce((n, f) => n + f.failedChecks, 0)} | ${r.retries} |`,
    ),
    "",
  ];
  for (const r of results) {
    lines.push(`## ${r.name}: ${r.error ? "ERROR" : r.pass ? "PASS" : "FAIL"}`, "");
    if (r.error) {
      lines.push(`- Error: ${r.error}`, "");
      continue;
    }
    lines.push(`- Project: ${r.projectId}, status ${r.status}`);
    lines.push(`- Teams: ${r.teams.join(", ") || "none"}; owner steps: ${r.ownerSteps}; model calls: ${r.modelCalls}`);
    for (const p of r.problems) lines.push(`- Problem: ${p}`);
    for (const f of r.failedChecks) lines.push(`- Step ${f.step} (${f.title}) failed its check ${f.failedChecks}x. Last notes: ${f.lastNotes.slice(0, 300)}`);
    for (const n of r.planRejections) lines.push(`- Plan sent back: ${n.slice(0, 300)}`);
    lines.push("");
  }
  return lines.join("\n");
}

const startedAt = new Date().toISOString().replace(/\.\d+Z$/, "Z");
console.log(`Running ${selected.length} case(s) against ${API}. This spends real model money.`);
const results = await Promise.all(
  selected.map((c) =>
    runCase(c).catch((err) => ({ name: c.name, pass: false, error: String(err.message ?? err), problems: [String(err)] })),
  ),
);
const md = markdown(results, startedAt);
const dir = join(root, "regression-results");
mkdirSync(dir, { recursive: true });
const stamp = startedAt.replace(/[:]/g, "-");
writeFileSync(join(dir, `${stamp}.json`), JSON.stringify({ startedAt, api: API, results }, null, 2));
writeFileSync(join(dir, `${stamp}.md`), md);
console.log("\n" + md);
console.log(`Reports: regression-results/${stamp}.{md,json}`);
process.exit(results.every((r) => r.pass) ? 0 : 1);
