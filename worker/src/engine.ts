/**
 * The orchestrator. Plain code, not an AI: it passes messages between the two models,
 * saves state in D1 and enforces the guardrails. `advance` does one unit of work for a
 * project and returns; the cron (or a user action) calls it again for the next one.
 */
import { num, type Env } from "./env";
import { estimate, type PlanStep } from "./estimate";
import { cost, modelConfig, ModelError, parseJson, type ModelCaller, type ModelConfig, type Role, type ThinkingLevel, type Usage } from "./models";
import * as P from "./prompts";
import {
  buildCast,
  leadOf,
  makerFor,
  needsMoreTeams,
  resolveTeams,
  reviewerOf,
  teamLabel,
  type Character,
  type TeamDef,
} from "./team";
import {
  ACTIVE_STATUSES,
  type ChecklistItem,
  type EventView,
  type ProjectStatus,
  type ProjectView,
  type StepBucket,
  type StepKind,
  type StepStatus,
  type StepView,
} from "./types";

export interface Deps {
  env: Env;
  callModel: ModelCaller;
  now?: () => number;
}

interface ProjectRow {
  id: string;
  created_at: number;
  status: ProjectStatus;
  resume_status: ProjectStatus | null;
  request: string;
  revision_note: string | null;
  problem: string | null;
  solution: string | null;
  acceptance_json: string | null;
  plan_notes: string | null;
  plan_rounds: number;
  checklist_json: string | null;
  estimate_json: string | null;
  cap_usd: number;
  preview_cap_usd: number;
  spent_usd: number;
  summary: string | null;
  escalation: string | null;
  solve_started_at: number | null;
  finished_at: number | null;
}

interface StepRow {
  id: string;
  project_id: string;
  idx: number;
  title: string;
  detail: string;
  check_text: string;
  kind: StepKind;
  bucket: StepBucket;
  depends_json: string;
  est_tokens: number;
  status: StepStatus;
  rounds: number;
  artifact: string | null;
  maker_notes: string | null;
  checker_notes: string | null;
  evidence: string | null;
  team: string | null;
  owner_steps_json: string | null;
}

interface EventRow {
  id: number;
  step_id: string | null;
  actor: string;
  model: string | null;
  action: string;
  started_at: number;
  finished_at: number | null;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  outcome: string | null;
  note: string | null;
  character_id: string | null;
  team: string | null;
  now_line: string | null;
  next_line: string | null;
  waiting_on: string | null;
  handoff_from: string | null;
  handoff_to: string | null;
  handed_over: string | null;
}

/** Thrown to stop the current run after the project has been escalated or failed. */
class Halt extends Error {}

export class UserError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** Longer than a queue consumer's 15-minute wall-time limit, so a live run never loses its lease. */
const LEASE_MS = 16 * 60 * 1000;
/** A project untouched this long, with no lease, has lost its queue chain; the cron re-queues it. */
const STALE_MS = 2 * 60 * 1000;
const MAX_REQUEST_CHARS = 8000;
const PRE_START: ProjectStatus[] = ["intake", "awaiting_approval", "planning", "plan_review", "awaiting_start"];

const now = (d: Deps) => (d.now ? d.now() : Date.now());
const db = (d: Deps) => d.env.DB;
const settings = (env: Env) => ({
  maxRounds: num(env.MAX_ROUNDS, 3),
  capUsd: num(env.PROJECT_CAP_USD, 2),
  previewCapUsd: num(env.PREVIEW_CAP_USD, 0.5),
  parallel: Math.max(1, num(env.PARALLEL_STEPS, 3)),
  maxTokens: num(env.MAX_OUTPUT_TOKENS, 16000),
  /** A redo of a failed step carries the old artifact and the checker's notes, so it gets more room. */
  retryMaxTokens: num(env.RETRY_OUTPUT_TOKENS, 24000),
  /** Hard ceiling for any single call, including the one retry after hitting the output limit. */
  outputCeiling: num(env.MAX_OUTPUT_CEILING, 64000),
  thinkingMake: (String(env.GEMINI_THINKING_MAKE ?? "low") as ThinkingLevel),
  thinkingCheck: (String(env.GEMINI_THINKING_CHECK ?? "medium") as ThinkingLevel),
  swapKinds: String(env.SWAP_KINDS ?? "research")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
});

function rolesFor(env: Env, kind: StepKind): { maker: ModelConfig; checker: ModelConfig } {
  const a = modelConfig(env, "A");
  const b = modelConfig(env, "B");
  return settings(env).swapKinds.includes(kind) ? { maker: b, checker: a } : { maker: a, checker: b };
}

function spec(p: ProjectRow): P.Spec {
  return { problem: p.problem ?? "", solution: p.solution ?? "", acceptance: JSON.parse(p.acceptance_json ?? "[]") };
}

// ---------------------------------------------------------------- data access

async function loadProject(d: Deps, id: string): Promise<ProjectRow> {
  const p = await db(d).prepare("SELECT * FROM projects WHERE id = ?").bind(id).first<ProjectRow>();
  if (!p) throw new UserError("project not found", 404);
  return p;
}

async function loadSteps(d: Deps, id: string): Promise<StepRow[]> {
  const r = await db(d).prepare("SELECT * FROM steps WHERE project_id = ? ORDER BY idx").bind(id).all<StepRow>();
  return r.results;
}

async function setProject(d: Deps, id: string, fields: Partial<Record<keyof ProjectRow, unknown>>): Promise<void> {
  const keys = Object.keys(fields);
  const sql = `UPDATE projects SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`;
  await db(d)
    .prepare(sql)
    .bind(...keys.map((k) => (fields as Record<string, unknown>)[k] ?? null), now(d), id)
    .run();
}

async function setStep(d: Deps, id: string, fields: Partial<Record<keyof StepRow | "started_at" | "finished_at", unknown>>): Promise<void> {
  const keys = Object.keys(fields);
  await db(d)
    .prepare(`UPDATE steps SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`)
    .bind(...keys.map((k) => (fields as Record<string, unknown>)[k] ?? null), id)
    .run();
}

interface LogEntry {
  stepId?: string | null;
  actor: string;
  cfg?: ModelConfig;
  action: string;
  startedAt: number;
  finishedAt?: number | null;
  tokensIn?: number;
  tokensOut?: number;
  costUsd?: number;
  outcome?: string | null;
  note?: string | null;
  /** Who did it (team view). */
  character?: Character | null;
  team?: string | null;
  /** Plain-language lines shown in the activity feed. */
  now?: string | null;
  next?: string | null;
  waiting?: string | null;
  /** Handoff events: from and to (team slug, 'reviewer', 'final' or 'owner') and what moved. */
  from?: string | null;
  to?: string | null;
  handed?: string | null;
}

async function log(d: Deps, projectId: string, e: LogEntry): Promise<number> {
  const r = await db(d)
    .prepare(
      `INSERT INTO events (project_id, step_id, actor, provider, model, action, started_at, finished_at, tokens_in, tokens_out, cost_usd, outcome, note,
         character_id, team, now_line, next_line, waiting_on, handoff_from, handoff_to, handed_over)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
    .bind(
      projectId,
      e.stepId ?? null,
      e.actor,
      e.cfg?.provider ?? null,
      e.cfg?.model ?? null,
      e.action,
      e.startedAt,
      e.finishedAt ?? null,
      e.tokensIn ?? 0,
      e.tokensOut ?? 0,
      e.costUsd ?? 0,
      e.outcome ?? null,
      e.note ?? null,
      e.character?.id ?? null,
      e.team ?? e.character?.team ?? null,
      e.now ?? null,
      e.next ?? null,
      e.waiting ?? null,
      e.from ?? null,
      e.to ?? null,
      e.handed ?? null,
    )
    .first<{ id: number }>();
  return r?.id ?? 0;
}

/** Fill in a call event once it finishes. */
async function finishEvent(
  d: Deps,
  id: number,
  f: { finishedAt: number; tokensIn?: number; tokensOut?: number; costUsd?: number; outcome: string; note?: string | null },
): Promise<void> {
  await db(d)
    .prepare("UPDATE events SET finished_at = ?, tokens_in = ?, tokens_out = ?, cost_usd = ?, outcome = ?, note = ? WHERE id = ?")
    .bind(f.finishedAt, f.tokensIn ?? 0, f.tokensOut ?? 0, f.costUsd ?? 0, f.outcome, f.note ?? null, id)
    .run();
}

/** Short form of a step title for one-line descriptions. */
const short = (t: string, n = 80) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

async function loadCast(d: Deps, projectId: string): Promise<{ teams: TeamDef[]; cast: Character[] }> {
  const teams = (await db(d).prepare("SELECT slug, name, purpose, ord FROM teams WHERE project_id = ? ORDER BY ord").bind(projectId).all<TeamDef>()).results;
  const cast = (
    await db(d)
      .prepare("SELECT id, name, role, team, provider, model, ord FROM characters WHERE project_id = ? ORDER BY ord")
      .bind(projectId)
      .all<Character>()
  ).results;
  return { teams, cast };
}

// ---------------------------------------------------------------- guardrails

async function escalate(d: Deps, p: ProjectRow, reason: string): Promise<never> {
  await setProject(d, p.id, { status: "escalated", resume_status: p.status, escalation: reason });
  await log(d, p.id, { actor: "system", action: "escalate", startedAt: now(d), finishedAt: now(d), outcome: "fail", note: reason, now: `Paused for Jake: ${short(reason, 160)}`, next: "Waiting for Jake to resume it" });
  await recordOutcome(d, p.id, "escalated");
  throw new Halt(reason);
}

async function fail(d: Deps, p: ProjectRow, reason: string): Promise<never> {
  await setProject(d, p.id, { status: "failed", resume_status: p.status, escalation: reason });
  await log(d, p.id, { actor: "system", action: "stopped", startedAt: now(d), finishedAt: now(d), outcome: "fail", note: reason, now: `Stopped after an error: ${short(reason, 160)}`, next: "Waiting for Jake to resume it" });
  await recordOutcome(d, p.id, "failed");
  throw new Halt(reason);
}

const approxTokens = (s: string) => Math.ceil(s.length / 3.5);

function capFor(p: ProjectRow): number {
  return PRE_START.includes(p.status) ? p.preview_cap_usd : p.cap_usd;
}

/** Worst-case cost of a call: its whole prompt plus the full output allowance. */
function worstCase(d: Deps, cfg: ModelConfig, system: string, prompt: string, allowance = settings(d.env).maxTokens): number {
  return cost(cfg, approxTokens(system + prompt), allowance);
}

async function ensureBudget(d: Deps, p: ProjectRow, reserve: number): Promise<void> {
  const fresh = await loadProject(d, p.id);
  const cap = capFor(p);
  if (fresh.spent_usd + reserve > cap) {
    await escalate(
      d,
      p,
      `Dollar cap reached: $${fresh.spent_usd.toFixed(2)} spent, next work could cost up to $${reserve.toFixed(2)}, cap is $${cap.toFixed(2)}.`,
    );
  }
}

interface CallOpts {
  stepId?: string | null;
  /** Output allowance (reply plus thinking). Defaults to MAX_OUTPUT_TOKENS. */
  maxTokens?: number;
  /** Gemini thinking level; ignored by Anthropic. */
  thinking?: ThinkingLevel;
  /** Team view: who is doing this, and the plain-language lines for the feed. */
  character?: Character | null;
  now?: string;
  next?: string;
}

async function charge(d: Deps, p: ProjectRow, usd: number): Promise<void> {
  if (usd > 0) await db(d).prepare("UPDATE projects SET spent_usd = spent_usd + ? WHERE id = ?").bind(usd, p.id).run();
}

/**
 * Make one model call, log it, and charge it to the project.
 * - A reply cut off at the output limit is retried once with double the allowance (up to the
 *   ceiling, and only if the budget allows). Anything else stops the project.
 * - Every attempt is logged with its tokens and cost, and billed usage is charged even when the
 *   call failed, so spend is never lost.
 */
async function call<T>(
  d: Deps,
  p: ProjectRow,
  cfg: ModelConfig,
  action: string,
  prompt: { system: string; prompt: string },
  opts: CallOpts = {},
): Promise<T> {
  const s = settings(d.env);
  const stepId = opts.stepId ?? null;
  let allowance = Math.min(opts.maxTokens ?? s.maxTokens, s.outputCeiling);
  for (let attempt = 1; ; attempt++) {
    const startedAt = now(d);
    // The event is written when the call starts (so the feed can show what is happening now)
    // and filled in when it finishes.
    const evId = await log(d, p.id, {
      stepId,
      actor: cfg.role,
      cfg,
      action,
      startedAt,
      outcome: "running",
      character: opts.character,
      now: attempt > 1 && opts.now ? `${opts.now} (again, with more room)` : opts.now,
      next: opts.next,
    });
    let res: Awaited<ReturnType<ModelCaller>>;
    try {
      res = await d.callModel(cfg, { ...prompt, maxTokens: allowance, thinking: opts.thinking });
    } catch (err) {
      const usage: Usage | undefined = err instanceof ModelError ? err.usage : undefined;
      await charge(d, p, usage?.costUsd ?? 0);
      const why = err instanceof ModelError ? err.message : `API error: ${(err as Error).message}`;
      const bigger = Math.min(allowance * 2, s.outputCeiling);
      const retry = err instanceof ModelError && err.kind === "max_tokens" && attempt === 1 && bigger > allowance;
      await finishEvent(d, evId, {
        finishedAt: now(d),
        tokensIn: usage?.tokensIn ?? 0,
        tokensOut: usage?.tokensOut ?? 0,
        costUsd: usage?.costUsd ?? 0,
        outcome: retry ? "retry" : "error",
        note: retry
          ? `${why}. Retrying once with ${bigger} tokens.`
          : usage
            ? why
            : `${why} (the provider reported no usage, so this call's cost could not be logged)`,
      });
      if (retry) {
        await ensureBudget(d, p, worstCase(d, cfg, prompt.system, prompt.prompt, bigger));
        allowance = bigger;
        continue;
      }
      return fail(d, p, `${action} by Model ${cfg.role} (${cfg.model}) failed: ${why}`);
    }
    await charge(d, p, res.costUsd);
    const usage = { finishedAt: now(d), tokensIn: res.tokensIn, tokensOut: res.tokensOut, costUsd: res.costUsd };
    try {
      const parsed = parseJson<T>(res.text);
      await finishEvent(d, evId, { ...usage, outcome: "ok" });
      return parsed;
    } catch (err) {
      await finishEvent(d, evId, { ...usage, outcome: "error", note: (err as Error).message });
      return fail(d, p, `${action} by Model ${cfg.role} (${cfg.model}) failed: ${(err as Error).message}`);
    }
  }
}

// ---------------------------------------------------------------- user actions

export async function createProject(d: Deps, request: string): Promise<string> {
  const text = request.trim();
  if (!text) throw new UserError("Describe the problem and the solution you want.");
  if (text.length > MAX_REQUEST_CHARS) throw new UserError(`Keep it under ${MAX_REQUEST_CHARS} characters.`);
  const s = settings(d.env);
  const id = crypto.randomUUID();
  const t = now(d);
  await db(d)
    .prepare(
      "INSERT INTO projects (id, created_at, updated_at, status, request, cap_usd, preview_cap_usd) VALUES (?, ?, ?, 'intake', ?, ?, ?)",
    )
    .bind(id, t, t, text, s.capUsd, s.previewCapUsd)
    .run();
  await log(d, id, { actor: "user", action: "submit", startedAt: t, finishedAt: t, outcome: "ok", now: "You sent your request", next: "Drafting a brief for you to approve" });
  return id;
}

export async function approveIntake(d: Deps, id: string): Promise<void> {
  const p = await loadProject(d, id);
  if (p.status !== "awaiting_approval") throw new UserError("Nothing to approve right now.", 409);
  await setProject(d, id, { status: "planning" });
  await log(d, id, { actor: "user", action: "approve", startedAt: now(d), finishedAt: now(d), outcome: "ok", now: "You approved the brief", next: "Planning the steps" });
}

export async function reviseIntake(d: Deps, id: string, note: string): Promise<void> {
  const p = await loadProject(d, id);
  if (p.status !== "awaiting_approval") throw new UserError("Nothing to revise right now.", 409);
  if (!note.trim()) throw new UserError("Say what to change.");
  await setProject(d, id, { status: "intake", revision_note: note.trim().slice(0, MAX_REQUEST_CHARS) });
  await log(d, id, { actor: "user", action: "revise", startedAt: now(d), finishedAt: now(d), outcome: "ok", note: note.trim().slice(0, 500), now: "You asked for changes to the brief", next: "Redrafting the brief" });
}

export async function startSolve(d: Deps, id: string, confirmedChecklist: boolean): Promise<void> {
  const p = await loadProject(d, id);
  if (p.status !== "awaiting_start") throw new UserError("This project isn't ready to start.", 409);
  const checklist = JSON.parse(p.checklist_json ?? "[]") as ChecklistItem[];
  if (checklist.length && !confirmedChecklist) throw new UserError("Confirm the before-we-start checklist first.");
  const est = p.estimate_json ? JSON.parse(p.estimate_json) : null;
  if (est && est.costLowUsd > p.cap_usd) {
    throw new UserError(`The low estimate ($${est.costLowUsd}) is above this project's $${p.cap_usd} cap. Jake needs to raise the cap first.`, 409);
  }
  await db(d).prepare("UPDATE steps SET status = 'external' WHERE project_id = ? AND bucket != 'model'").bind(id).run();
  await setProject(d, id, { status: "solving", solve_started_at: now(d) });
  await log(d, id, { actor: "user", action: "start", startedAt: now(d), finishedAt: now(d), outcome: "ok", now: "You started the solve", next: "The teams start on the first steps" });
}

/** Jake clears an escalation: optionally raise the cap; the stuck step gets fresh rounds. */
export async function resume(d: Deps, id: string, capUsd?: number): Promise<void> {
  const p = await loadProject(d, id);
  if (p.status !== "escalated" && p.status !== "failed") throw new UserError("Nothing to resume.", 409);
  const back = p.resume_status ?? "intake";
  const fields: Record<string, unknown> = { status: back, resume_status: null, escalation: null };
  if (capUsd !== undefined) {
    if (!(capUsd > 0 && capUsd <= 500)) throw new UserError("Cap must be between $0 and $500.");
    if (PRE_START.includes(back)) fields.preview_cap_usd = capUsd;
    else fields.cap_usd = capUsd;
  }
  if (back === "plan_review" || back === "planning") fields.plan_rounds = 0;
  await setProject(d, id, fields);
  await db(d)
    .prepare("UPDATE steps SET rounds = 0 WHERE project_id = ? AND status IN ('failed', 'made', 'pending') AND rounds > 0")
    .bind(id)
    .run();
  await log(d, id, { actor: "user", action: "resume", startedAt: now(d), finishedAt: now(d), outcome: "ok", note: capUsd ? `cap $${capUsd}` : null, now: "You resumed the project", next: "Picking up where it stopped" });
}

// ---------------------------------------------------------------- the loop

/** Do one unit of work for a project. Returns true if it did anything. */
export async function advance(d: Deps, id: string): Promise<boolean> {
  const p = await loadProject(d, id);
  try {
    switch (p.status) {
      case "intake":
        await runIntake(d, p);
        return true;
      case "planning":
        await runPlan(d, p);
        return true;
      case "plan_review":
        await runPlanReview(d, p);
        return true;
      case "solving":
        return await runSolve(d, p);
      case "final_check":
        await runFinalCheck(d, p);
        return true;
      default:
        return false;
    }
  } catch (err) {
    if (err instanceof Halt) return true;
    // Unexpected (a bug or a database error): stop rather than retry silently.
    const fresh = await loadProject(d, id);
    if (ACTIVE_STATUSES.includes(fresh.status)) {
      await log(d, id, { actor: "system", action: "error", startedAt: now(d), finishedAt: now(d), outcome: "error", note: String(err) });
      await setProject(d, id, { status: "failed", resume_status: fresh.status, escalation: `Unexpected error: ${String(err)}` });
    }
    return true;
  }
}

async function runIntake(d: Deps, p: ProjectRow): Promise<void> {
  const a = modelConfig(d.env, "A");
  const prompt = { system: P.intake.system, prompt: P.intake.prompt(p.request, p.revision_note) };
  await ensureBudget(d, p, worstCase(d, a, prompt.system, prompt.prompt));
  const r = await call<{ problem?: string; solution?: string; acceptance?: string[] }>(d, p, a, "intake", prompt, {
    now: "Reading your request and drafting the brief",
    next: "You approve it or ask for changes",
  });
  const acceptance = (r.acceptance ?? []).filter((c) => typeof c === "string" && c.trim()).slice(0, 10);
  if (!r.problem || !r.solution || !acceptance.length) await fail(d, p, "Intake reply was missing the problem, solution or checks.");
  await setProject(d, p.id, {
    status: "awaiting_approval",
    problem: stripRoleLabels(r.problem!),
    solution: stripRoleLabels(r.solution!),
    acceptance_json: JSON.stringify(acceptance.map(stripRoleLabels)),
  });
}

/** Titles of steps that only review, audit or proofread other work. */
const SELF_REVIEW =
  /\b(audit|audits|auditing|proofread|proof-read|proofreading|self[- ]review|compliance[- ]check|quality[- ](check|assurance|review)|qa (pass|check|review)|fact[- ]check|double[- ]check|final (review|check|pass)|sanity[- ]check|review (and|&|then) (correct|revise|fix|edit|polish)|verify (and|&|then) (correct|revise|fix))\b/i;

/** 1-based indexes of model steps that are self-review busywork. */
export function selfReviewSteps(steps: { title: string; bucket: string }[]): number[] {
  return steps.flatMap((x, i) => (x.bucket === "model" && SELF_REVIEW.test(x.title) ? [i + 1] : []));
}

/** Role labels the models sometimes put in customer-facing text ("Maker: ...", "Checker: ..."). */
export function stripRoleLabels(text: string): string {
  return text.replace(/^[ \t]*(\*\*)?(maker|checker|model [ab])(\*\*)?[ \t]*:[ \t]*(\*\*)?[ \t]*/gim, "");
}

interface PlanReply {
  teams?: { name?: string; purpose?: string }[];
  steps?: { title?: string; detail?: string; check?: string; kind?: string; bucket?: string; team?: string; depends_on?: number[]; est_tokens?: number }[];
  note?: string;
}

/** Send a plan back to the planner without paying for a review. */
async function sendPlanBack(d: Deps, p: ProjectRow, notes: string, nowLine: string): Promise<void> {
  const rounds = p.plan_rounds + 1;
  await setProject(d, p.id, { plan_rounds: rounds, plan_notes: notes });
  await log(d, p.id, { actor: "system", action: "plan_verdict", startedAt: now(d), finishedAt: now(d), outcome: "fail", note: notes, now: nowLine, next: "Replanning" });
  if (rounds >= settings(d.env).maxRounds) await escalate(d, p, `Plan rejected ${rounds} times. Last notes: ${notes}`);
}

/** Owner actions a maker listed: [{title, detail}] or plain strings. */
function ownerItems(v: unknown): { title: string; detail: string | null }[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) =>
      typeof x === "string"
        ? { title: x, detail: null }
        : x && typeof x === "object"
          ? { title: String((x as { title?: unknown }).title ?? ""), detail: (x as { detail?: unknown }).detail ? String((x as { detail?: unknown }).detail) : null }
          : { title: "", detail: null },
    )
    .filter((x) => x.title.trim())
    .slice(0, 20)
    .map((x) => ({ title: x.title.trim().slice(0, 200), detail: x.detail?.slice(0, 1000) ?? null }));
}

async function runPlan(d: Deps, p: ProjectRow): Promise<void> {
  const a = modelConfig(d.env, "A");
  const prompt = { system: P.plan.system, prompt: P.plan.prompt(spec(p), p.plan_notes) };
  await ensureBudget(d, p, worstCase(d, a, prompt.system, prompt.prompt));
  const r = await call<PlanReply>(d, p, a, "plan", prompt, {
    now: "Planning the steps and choosing the teams",
    next: "The reviewer checks the plan before any work starts",
  });
  const raw = Array.isArray(r.steps) ? r.steps.slice(0, 20) : [];

  if (!raw.length) {
    // "Nothing worth doing right now" is a valid outcome: end without spending more.
    await setProject(d, p.id, { status: "done", summary: r.note || "Nothing worth doing right now.", finished_at: now(d) });
    return;
  }

  // The checker already reviews every step, so a plan with its own review/audit step is sent
  // straight back (no reviewer call spent on it).
  const reviewSteps = selfReviewSteps(raw.map((x) => ({ title: String(x.title ?? ""), bucket: String(x.bucket ?? "model") })));
  if (reviewSteps.length) {
    const rounds = p.plan_rounds + 1;
    const notes = `Remove ${reviewSteps.map((i) => `step ${i} ("${raw[i - 1].title}")`).join(" and ")}. Never add self-review, audit, compliance-check or proofreading steps: an independent checker already checks every step against its check. Fold any count or rule into the producing step's own check instead.`;
    void rounds;
    await sendPlanBack(d, p, notes, "The plan was sent back automatically: it had a review step, and the reviewer already checks every step");
    return; // still "planning": the next run replans with these notes
  }

  const kinds: StepKind[] = ["build", "write", "research"];
  const buckets: StepBucket[] = ["model", "user", "blocker"];
  const bucketOf = (x: { bucket?: string }) => (buckets.includes(x.bucket as StepBucket) ? (x.bucket as StepBucket) : "model");
  const kindOf = (x: { kind?: string }) => (kinds.includes(x.kind as StepKind) ? (x.kind as StepKind) : "write");

  // Teams: only the ones needed, and at least two for any job with two or more model steps.
  const { teams, stepTeams } = resolveTeams(Array.isArray(r.teams) ? r.teams : [], raw.map((x) => ({ bucket: bucketOf(x), team: x.team })));
  if (needsMoreTeams(stepTeams, raw.map(bucketOf))) {
    const modelCount = raw.filter((x) => bucketOf(x) === "model").length;
    await sendPlanBack(
      d,
      p,
      `This job has ${modelCount} steps but puts them all in one team. Group the steps into at least two teams by the kind of work (for example Research, Sales and Marketing, Finance, Technology, Writing), and use only the teams this problem needs.`,
      "The plan was sent back automatically: a multi-step job needs at least two teams",
    );
    return;
  }
  const cast = buildCast(
    teams,
    raw.map((x, i) => ({ idx: i + 1, bucket: bucketOf(x), team: stepTeams[i], maker: rolesFor(d.env, kindOf(x)).maker })),
    a,
    () => crypto.randomUUID(),
  );

  const stmts = [
    db(d).prepare("DELETE FROM steps WHERE project_id = ?").bind(p.id),
    db(d).prepare("DELETE FROM teams WHERE project_id = ?").bind(p.id),
    db(d).prepare("DELETE FROM characters WHERE project_id = ?").bind(p.id),
    db(d).prepare("DELETE FROM owner_steps WHERE project_id = ?").bind(p.id),
  ];
  for (const t of teams) {
    stmts.push(db(d).prepare("INSERT INTO teams (project_id, slug, name, purpose, ord) VALUES (?, ?, ?, ?, ?)").bind(p.id, t.slug, t.name, t.purpose, t.ord));
  }
  for (const c of cast) {
    stmts.push(
      db(d)
        .prepare("INSERT INTO characters (id, project_id, name, role, team, provider, model, ord) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(c.id, p.id, c.name, c.role, c.team, c.provider, c.model, c.ord),
    );
  }
  raw.forEach((x, i) => {
    if (bucketOf(x) === "model") return;
    stmts.push(
      db(d)
        .prepare("INSERT INTO owner_steps (id, project_id, source, step_idx, title, detail, blocker, created_at) VALUES (?, ?, 'plan', ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), p.id, i + 1, String(x.title ?? `Step ${i + 1}`).slice(0, 300), String(x.detail ?? "").slice(0, 4000), bucketOf(x) === "blocker" ? 1 : 0, now(d)),
    );
  });
  raw.forEach((s, i) => {
    const idx = i + 1;
    const deps = (Array.isArray(s.depends_on) ? s.depends_on : [])
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= raw.length && n !== idx);
    stmts.push(
      db(d)
        .prepare(
          `INSERT INTO steps (id, project_id, idx, title, detail, check_text, kind, bucket, depends_json, est_tokens, team, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        )
        .bind(
          crypto.randomUUID(),
          p.id,
          idx,
          String(s.title ?? `Step ${idx}`).slice(0, 300),
          String(s.detail ?? "").slice(0, 4000),
          String(s.check ?? "").slice(0, 1000),
          kinds.includes(s.kind as StepKind) ? s.kind : "write",
          buckets.includes(s.bucket as StepBucket) ? s.bucket : "model",
          JSON.stringify([...new Set(deps)]),
          Math.min(Math.max(Math.round(Number(s.est_tokens) || 2000), 200), 30000),
          stepTeams[i],
        ),
    );
  });
  await db(d).batch(stmts);

  // Credit the plan to whoever leads this job, and say who does what.
  const lead = leadOf(cast) ?? cast.find((c) => c.role === "maker") ?? null;
  const reviewer = reviewerOf(cast);
  if (lead) {
    await db(d)
      .prepare("UPDATE events SET character_id = ? WHERE id = (SELECT MAX(id) FROM events WHERE project_id = ? AND action = 'plan')")
      .bind(lead.id, p.id)
      .run();
  }
  const makers = cast.filter((c) => c.role === "maker");
  const crew = teams
    .map((t) => `${t.name} (${makers.filter((m) => m.team === t.slug).map((m) => m.name).join(", ")})`)
    .join(", ");
  await log(d, p.id, {
    actor: "system",
    action: "teams",
    startedAt: now(d),
    finishedAt: now(d),
    outcome: "ok",
    character: lead,
    now:
      teams.length > 1
        ? `${lead?.name ?? "The lead"} split the work across ${teams.length} teams: ${crew}`
        : `${makers[0]?.name ?? "One maker"} on ${teamLabel(teams, teams[0]?.slug ?? null)} will do this job`,
    next: `${reviewer?.name ?? "The reviewer"} checks the plan`,
  });
  await setProject(d, p.id, { status: "plan_review" });
}

async function runPlanReview(d: Deps, p: ProjectRow): Promise<void> {
  const b = modelConfig(d.env, "B");
  const steps = await loadSteps(d, p.id);
  const planView = steps.map((s) => ({
    step: s.idx,
    title: s.title,
    detail: s.detail,
    check: s.check_text,
    kind: s.kind,
    bucket: s.bucket,
    depends_on: JSON.parse(s.depends_json),
  }));
  const prompt = { system: P.planReview.system, prompt: P.planReview.prompt(spec(p), planView) };
  await ensureBudget(d, p, worstCase(d, b, prompt.system, prompt.prompt));
  const { cast } = await loadCast(d, p.id);
  const reviewer = reviewerOf(cast) ?? null;
  const rName = reviewer?.name ?? "The reviewer";
  const r = await call<{ approved?: boolean; notes?: string }>(d, p, b, "plan_review", prompt, {
    thinking: settings(d.env).thinkingCheck,
    character: reviewer,
    now: `${rName} is checking the plan before any work starts`,
    next: "If it passes, you get the free preview",
  });
  const s = settings(d.env);

  if (r.approved !== true) {
    const rounds = p.plan_rounds + 1;
    await setProject(d, p.id, { plan_rounds: rounds, plan_notes: r.notes ?? "Rejected without notes." });
    await log(d, p.id, {
      actor: "B",
      action: "plan_verdict",
      startedAt: now(d),
      finishedAt: now(d),
      outcome: "fail",
      note: r.notes ?? null,
      character: reviewer,
      now: `${rName} sent the plan back: ${short(r.notes ?? "no notes", 140)}`,
      next: "Replanning",
    });
    if (rounds >= s.maxRounds) {
      await escalate(d, { ...p, status: "planning" }, `Plan rejected ${rounds} times. Last notes: ${r.notes ?? "none"}`);
    }
    await setProject(d, p.id, { status: "planning" });
    return;
  }

  await log(d, p.id, {
    actor: "B",
    action: "plan_verdict",
    startedAt: now(d),
    finishedAt: now(d),
    outcome: "pass",
    note: r.notes ?? null,
    character: reviewer,
    now: `${rName} approved the plan`,
    next: "Your free preview is ready",
  });
  const checklist: ChecklistItem[] = steps
    .filter((x) => x.bucket !== "model")
    .map((x) => ({ step: x.idx, bucket: x.bucket as "user" | "blocker", title: x.title, detail: x.detail }));
  const planSteps: PlanStep[] = steps.map((x) => ({
    idx: x.idx,
    bucket: x.bucket,
    dependsOn: JSON.parse(x.depends_json),
    estTokens: x.est_tokens,
    text: `${x.title}\n${x.detail}\n${x.check_text}`,
    ...rolesFor(d.env, x.kind),
  }));
  const est = estimate(planSteps, b, s.maxRounds);
  await setProject(d, p.id, {
    status: "awaiting_start",
    checklist_json: JSON.stringify(checklist),
    estimate_json: JSON.stringify(est),
  });
  const spent = (await loadProject(d, p.id)).spent_usd;
  await db(d)
    .prepare(
      `INSERT INTO estimates (project_id, estimated_at, model_steps, math_heavy, est_low_usd, est_high_usd, est_minutes_low, est_minutes_high, preview_usd)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(project_id) DO UPDATE SET estimated_at = excluded.estimated_at, model_steps = excluded.model_steps,
         math_heavy = excluded.math_heavy, est_low_usd = excluded.est_low_usd, est_high_usd = excluded.est_high_usd,
         est_minutes_low = excluded.est_minutes_low, est_minutes_high = excluded.est_minutes_high, preview_usd = excluded.preview_usd`,
    )
    .bind(p.id, now(d), est.modelSteps, est.mathHeavy ? 1 : 0, est.costLowUsd, est.costHighUsd, est.minutesLow, est.minutesHigh, spent)
    .run();
}

/**
 * Record actual cost and time against the estimate when a project stops (done, escalated or
 * failed). Only projects that got an estimate have a row; the latest stop wins, so a resumed
 * project's row reflects its final outcome.
 */
async function recordOutcome(d: Deps, id: string, outcome: "done" | "escalated" | "failed"): Promise<void> {
  const p = await db(d)
    .prepare("SELECT spent_usd, solve_started_at FROM projects WHERE id = ?")
    .bind(id)
    .first<{ spent_usd: number; solve_started_at: number | null }>();
  if (!p) return;
  const since = p.solve_started_at ?? Number.MAX_SAFE_INTEGER;
  const agg = await db(d)
    .prepare(
      `SELECT COALESCE(SUM(cost_usd), 0) AS solve_usd,
              SUM(CASE WHEN model IS NOT NULL THEN 1 ELSE 0 END) AS calls,
              SUM(CASE WHEN outcome = 'retry' THEN 1 ELSE 0 END) AS retries
       FROM events WHERE project_id = ? AND started_at >= ?`,
    )
    .bind(id, since)
    .first<{ solve_usd: number; calls: number | null; retries: number | null }>();
  const t = now(d);
  await db(d)
    .prepare(
      `UPDATE estimates SET outcome = ?, recorded_at = ?, actual_solve_usd = ?, actual_total_usd = ?, actual_solve_minutes = ?,
         model_calls = ?, retries = ? WHERE project_id = ?`,
    )
    .bind(
      outcome,
      t,
      p.solve_started_at ? (agg?.solve_usd ?? 0) : 0,
      p.spent_usd,
      p.solve_started_at ? (t - p.solve_started_at) / 60000 : 0,
      agg?.calls ?? 0,
      agg?.retries ?? 0,
      id,
    )
    .run();
}

type Action = { type: "make" | "check"; step: StepRow; role: Role };

async function runSolve(d: Deps, p: ProjectRow): Promise<boolean> {
  const s = settings(d.env);
  const steps = await loadSteps(d, p.id);
  const done = new Set(steps.filter((x) => x.status === "passed" || x.status === "external").map((x) => x.idx));
  const modelSteps = steps.filter((x) => x.bucket === "model");

  if (modelSteps.every((x) => x.status === "passed")) {
    await setProject(d, p.id, { status: "final_check" });
    return true;
  }

  const ready = modelSteps.filter(
    (x) => x.status !== "passed" && (JSON.parse(x.depends_json) as number[]).every((dep) => done.has(dep)),
  );
  // Checks first: they unblock later steps. Then makes, in plan order.
  const queue: Action[] = [
    ...ready.filter((x) => x.status === "made").map((x) => ({ type: "check" as const, step: x, role: rolesFor(d.env, x.kind).checker.role })),
    ...ready
      .filter((x) => x.status === "pending" || x.status === "failed")
      .map((x) => ({ type: "make" as const, step: x, role: rolesFor(d.env, x.kind).maker.role })),
  ];

  if (!queue.length) {
    const waiting = modelSteps.filter((x) => x.status !== "passed").map((x) => x.idx);
    await escalate(d, p, `The plan is stuck: steps ${waiting.join(", ")} wait on dependencies that cannot finish.`);
  }

  const batch = queue.slice(0, s.parallel);
  await logIdle(d, p, batch, queue, modelSteps, done);
  const ct = await loadCast(d, p.id);

  // Reserve the worst case for the whole batch up front, so parallel calls can't jointly overrun.
  const prompts = await Promise.all(batch.map((a) => buildPrompt(d, p, a, steps)));
  const reserve = prompts.reduce((n, x, i) => n + worstCase(d, cfgFor(d, batch[i]), x.system, x.prompt, allowanceFor(d, batch[i])), 0);
  await ensureBudget(d, p, reserve);

  const results = await Promise.allSettled(batch.map((a, i) => runAction(d, p, a, prompts[i], ct, steps)));
  const halted = results.find((r) => r.status === "rejected");
  if (halted && halted.status === "rejected" && !(halted.reason instanceof Halt)) throw halted.reason;
  return true;
}

/** Output allowance for an action: a redo of a failed step gets more room for its larger prompt and rewrite. */
function allowanceFor(d: Deps, a: Action): number {
  const s = settings(d.env);
  return a.type === "make" && a.step.status === "failed" ? Math.max(s.retryMaxTokens, s.maxTokens) : s.maxTokens;
}

function cfgFor(d: Deps, a: Action): ModelConfig {
  const r = rolesFor(d.env, a.step.kind);
  return a.type === "make" ? r.maker : r.checker;
}

function depArtifacts(step: StepRow, all: StepRow[]) {
  const deps = JSON.parse(step.depends_json) as number[];
  return all
    .filter((x) => deps.includes(x.idx) && x.bucket === "model" && x.artifact)
    .map((x) => ({ idx: x.idx, title: x.title, artifact: x.artifact as string }));
}

async function buildPrompt(_d: Deps, p: ProjectRow, a: Action, all: StepRow[]) {
  const st = { idx: a.step.idx, title: a.step.title, detail: a.step.detail, check: a.step.check_text };
  if (a.type === "make") {
    return {
      system: P.make.system,
      prompt: P.make.prompt({
        spec: spec(p),
        step: st,
        dependencies: depArtifacts(a.step, all),
        checkerNotes: a.step.status === "failed" ? a.step.checker_notes : null,
        previousArtifact: a.step.status === "failed" ? a.step.artifact : null,
      }),
    };
  }
  // The checker gets the artifact, never the maker's notes.
  return {
    system: P.check.system,
    prompt: P.check.prompt({ spec: spec(p), step: st, artifact: a.step.artifact ?? "", dependencies: depArtifacts(a.step, all) }),
  };
}

async function runAction(
  d: Deps,
  p: ProjectRow,
  a: Action,
  prompt: { system: string; prompt: string },
  ct: { teams: TeamDef[]; cast: Character[] },
  all: StepRow[],
): Promise<void> {
  const cfg = cfgFor(d, a);
  const s = settings(d.env);
  const step = a.step;
  const roles = rolesFor(d.env, step.kind);
  const maker = makerFor(ct.cast, step.team, roles.maker) ?? null;
  const reviewer = reviewerOf(ct.cast) ?? null;
  const mName = maker?.name ?? `Model ${roles.maker.role}`;
  const rName = reviewer?.name ?? "The reviewer";
  const onTeam = `${mName} on ${teamLabel(ct.teams, step.team)}`;
  const label = `step ${step.idx} (${short(step.title, 60)})`;
  const handoff = (e: Partial<LogEntry> & { from: string | null; to: string; handed: string; now: string }) =>
    log(d, p.id, { stepId: step.id, actor: "system", action: "handoff", startedAt: now(d), finishedAt: now(d), outcome: "ok", ...e });

  if (a.type === "make") {
    if (step.rounds === 0 && step.status === "pending") await setStep(d, step.id, { started_at: now(d) });
    const redo = step.status === "failed";
    const r = await call<{ artifact?: string; notes?: string; needs_human?: string | null; owner_steps?: unknown }>(d, p, cfg, "make", prompt, {
      stepId: step.id,
      maxTokens: allowanceFor(d, a),
      thinking: s.thinkingMake,
      character: maker,
      now: `${onTeam} is ${redo ? "redoing" : "writing"} ${label}${redo ? " using the review notes" : ""}`,
      next: `Then ${rName} reviews it`,
    });
    if (r.needs_human) {
      await setStep(d, step.id, { maker_notes: r.notes ?? null });
      await escalate(d, p, `Step ${step.idx} needs a person: ${r.needs_human}`);
    }
    if (!r.artifact || !String(r.artifact).trim()) await fail(d, p, `Step ${step.idx}: the maker returned an empty artifact.`);
    await setStep(d, step.id, {
      status: "made",
      artifact: String(r.artifact),
      maker_notes: r.notes ?? null,
      owner_steps_json: JSON.stringify(ownerItems(r.owner_steps)),
    });
    await handoff({
      character: maker,
      from: step.team,
      to: "reviewer",
      handed: `Step ${step.idx} draft: ${short(step.title)}`,
      now: `${mName} handed ${label} to ${rName} for review`,
    });
    return;
  }

  const dependents = all.filter((x) => x.bucket === "model" && (JSON.parse(x.depends_json) as number[]).includes(step.idx));
  const nextTeams = [...new Set(dependents.map((x) => x.team))];

  const r = await call<{ pass?: boolean; evidence?: string; notes?: string }>(d, p, cfg, "check", prompt, {
    stepId: step.id,
    thinking: s.thinkingCheck,
    character: reviewer,
    now: `${rName} is reviewing ${label} against its check`,
    next: nextTeams.length
      ? `If it passes, it goes to ${nextTeams.map((t) => teamLabel(ct.teams, t)).join(" and ")}`
      : `If it passes, step ${step.idx} is done`,
  });
  const passed = r.pass === true;
  await db(d)
    .prepare("UPDATE events SET outcome = ? WHERE id = (SELECT MAX(id) FROM events WHERE project_id = ? AND step_id = ? AND action = 'check')")
    .bind(passed ? "pass" : "fail", p.id, step.id)
    .run();
  if (passed) {
    await setStep(d, step.id, { status: "passed", evidence: r.evidence ?? null, checker_notes: r.notes ?? null, finished_at: now(d) });
    // The person's own actions from this step become first-class owner steps.
    const items = ownerItems(JSON.parse(step.owner_steps_json ?? "[]"));
    await db(d).batch([
      db(d).prepare("DELETE FROM owner_steps WHERE project_id = ? AND source = 'work' AND step_idx = ?").bind(p.id, step.idx),
      ...items.map((it) =>
        db(d)
          .prepare("INSERT INTO owner_steps (id, project_id, source, step_idx, title, detail, blocker, created_at) VALUES (?, ?, 'work', ?, ?, ?, 0, ?)")
          .bind(crypto.randomUUID(), p.id, step.idx, it.title, it.detail, now(d)),
      ),
    ]);
    if (nextTeams.length) {
      for (const t of nextTeams) {
        await handoff({
          character: reviewer,
          from: "reviewer",
          to: t ?? "final",
          handed: `Approved step ${step.idx}: ${short(step.title)}`,
          now: `${rName} passed ${label} and handed it to ${teamLabel(ct.teams, t)}`,
        });
      }
    } else {
      await handoff({
        character: reviewer,
        from: "reviewer",
        to: "final",
        handed: `Approved step ${step.idx}: ${short(step.title)}`,
        now: `${rName} passed ${label}; it waits for the final sign-off`,
      });
    }
    return;
  }
  const rounds = step.rounds + 1;
  await setStep(d, step.id, { status: "failed", rounds, evidence: r.evidence ?? null, checker_notes: r.notes ?? "Failed without notes." });
  await handoff({
    character: reviewer,
    from: "reviewer",
    to: step.team ?? "reviewer",
    handed: `Step ${step.idx} with review notes`,
    now: `${rName} sent ${label} back to ${mName}: ${short(r.notes ?? "no notes", 140)}`,
    next: rounds >= s.maxRounds ? "Out of tries, so it goes to Jake" : `${mName} redoes it`,
  });
  if (rounds >= s.maxRounds) {
    await escalate(d, p, `Step ${step.idx} ("${step.title}") failed its check ${rounds} times. Last notes: ${r.notes ?? "none"}`);
  }
}

/**
 * Record when a model's queue runs dry, and why. Logged once per dry spell (not every tick),
 * so the roll-up can show what caused idle time.
 */
async function logIdle(d: Deps, p: ProjectRow, batch: Action[], queue: Action[], modelSteps: StepRow[], done: Set<number>): Promise<void> {
  for (const role of ["A", "B"] as Role[]) {
    if (batch.some((a) => a.role === role)) continue;
    const last = await db(d)
      .prepare("SELECT action FROM events WHERE project_id = ? AND actor = ? ORDER BY id DESC LIMIT 1")
      .bind(p.id, role)
      .first<{ action: string }>();
    if (last?.action === "queue_empty") continue;
    const other = role === "A" ? "B" : "A";
    const queuedForMe = queue.some((a) => a.role === role);
    const blockedCount = modelSteps.filter((x) => x.status !== "passed").length;
    const cause = queuedForMe
      ? "parallel limit reached; work is queued"
      : blockedCount
        ? `waiting on Model ${other} or on step dependencies`
        : "nothing left for this model";
    // What exactly this model is waiting on, from the real state of the steps.
    const mine = (x: StepRow) => rolesFor(d.env, x.kind).maker.role === role;
    const inReview = modelSteps.find((x) => x.status === "made" && mine(x));
    const blocked = modelSteps.find((x) => mine(x) && (x.status === "pending" || x.status === "failed") && (JSON.parse(x.depends_json) as number[]).some((dep) => !done.has(dep)));
    const firstDep = blocked ? (JSON.parse(blocked.depends_json) as number[]).find((dep) => !done.has(dep)) : undefined;
    const waiting = queuedForMe
      ? "a free slot (the parallel limit is reached)"
      : inReview
        ? `the review of step ${inReview.idx}`
        : blocked && firstDep !== undefined
          ? `step ${firstDep} to pass review before step ${blocked.idx} can start`
          : batch.length
            ? batch.map((a) => `step ${a.step.idx} to be ${a.type === "make" ? "written" : "reviewed"}`).join(" and ")
            : blockedCount
              ? `Model ${other} to finish its steps`
              : null;
    await log(d, p.id, {
      actor: role,
      action: "queue_empty",
      startedAt: now(d),
      finishedAt: now(d),
      note: cause,
      now: waiting ? `Model ${role} has no work right now` : `Model ${role} has nothing left to do`,
      waiting,
    });
  }
}

async function runFinalCheck(d: Deps, p: ProjectRow): Promise<void> {
  const b = modelConfig(d.env, "B");
  const steps = await loadSteps(d, p.id);
  const work = steps.filter((x) => x.bucket === "model").map((x) => ({ idx: x.idx, title: x.title, artifact: x.artifact ?? "" }));
  const userSteps = steps.filter((x) => x.bucket !== "model").map((x) => `Step ${x.idx}: ${x.title}`);
  const prompt = { system: P.finalCheck.system, prompt: P.finalCheck.prompt(spec(p), work, userSteps) };
  await ensureBudget(d, p, worstCase(d, b, prompt.system, prompt.prompt));
  const { cast } = await loadCast(d, p.id);
  const reviewer = reviewerOf(cast) ?? null;
  const rName = reviewer?.name ?? "The reviewer";
  const r = await call<{ results?: { check?: string; pass?: boolean; evidence?: string }[]; summary?: string }>(d, p, b, "final_check", prompt, {
    thinking: settings(d.env).thinkingCheck,
    character: reviewer,
    now: `${rName} is doing the final sign-off against every "Done means" item`,
    next: "Then the finished work comes to you",
  });
  const results = Array.isArray(r.results) ? r.results : [];
  const acceptance = spec(p).acceptance;
  const failed = results.filter((x) => x.pass !== true);
  if (results.length < acceptance.length || failed.length) {
    const list = failed.map((x) => `"${x.check}": ${x.evidence ?? ""}`).join("; ") || "not every check was answered";
    await escalate(d, p, `Final check did not pass: ${list}`);
  }
  await setProject(d, p.id, { status: "done", summary: r.summary ?? "All acceptance checks passed.", finished_at: now(d) });
  const owned = await db(d).prepare("SELECT COUNT(*) AS n FROM owner_steps WHERE project_id = ?").bind(p.id).first<{ n: number }>();
  const n = owned?.n ?? 0;
  await log(d, p.id, {
    actor: "system",
    action: "handoff",
    startedAt: now(d),
    finishedAt: now(d),
    outcome: "ok",
    character: reviewer,
    from: "reviewer",
    to: "owner",
    handed: `Finished work and summary${n ? `, plus ${n} step${n === 1 ? "" : "s"} only you can do` : ""}`,
    now: `${rName} signed off and handed the finished work to you`,
    next: n ? `Your steps: ${n} thing${n === 1 ? "" : "s"} only you can do` : null,
  });
  await recordOutcome(d, p.id, "done");
}

// ---------------------------------------------------------------- scheduling

/** Acquire a short lease so the cron and a user-triggered run never advance one project twice. */
async function acquire(d: Deps, id: string): Promise<boolean> {
  const t = now(d);
  const r = await db(d)
    .prepare(
      "UPDATE projects SET lease_until = ?, updated_at = ? WHERE id = ? AND (lease_until IS NULL OR lease_until < ?) RETURNING id",
    )
    .bind(t + LEASE_MS, t, id, t)
    .first<{ id: string }>();
  return Boolean(r);
}

async function release(d: Deps, id: string): Promise<void> {
  await db(d).prepare("UPDATE projects SET lease_until = NULL, updated_at = ? WHERE id = ?").bind(now(d), id).run();
}

/**
 * Advance one project by one step under a lease. Returns true when the project is still
 * active afterwards, so the caller should queue its next step.
 */
export async function runOne(d: Deps, id: string): Promise<boolean> {
  if (!(await acquire(d, id))) return false; // another run holds it; that run queues the next step
  try {
    await advance(d, id);
  } finally {
    await release(d, id);
  }
  const p = await db(d).prepare("SELECT status FROM projects WHERE id = ?").bind(id).first<{ status: ProjectStatus }>();
  return Boolean(p && ACTIVE_STATUSES.includes(p.status));
}

/**
 * Cron sweeper: active projects nobody has touched for `staleMs` and that hold no lease.
 * Normally each step queues the next one, so this only finds chains that broke (a crashed
 * run, a dropped message). The caller re-queues them.
 */
export async function stalled(d: Deps, staleMs = STALE_MS, limit = 25): Promise<string[]> {
  const t = now(d);
  const placeholders = ACTIVE_STATUSES.map(() => "?").join(", ");
  const r = await db(d)
    .prepare(
      `SELECT id FROM projects WHERE status IN (${placeholders}) AND (lease_until IS NULL OR lease_until < ?) AND updated_at < ? ORDER BY updated_at LIMIT ?`,
    )
    .bind(...ACTIVE_STATUSES, t, t - staleMs, limit)
    .all<{ id: string }>();
  return r.results.map((x) => x.id);
}

// ---------------------------------------------------------------- views

export async function projectView(d: Deps, id: string): Promise<ProjectView> {
  const p = await loadProject(d, id);
  const steps = await loadSteps(d, id);
  const events = (await db(d).prepare("SELECT * FROM events WHERE project_id = ? ORDER BY id").bind(id).all<EventRow>()).results;
  const idxById = new Map(steps.map((x) => [x.id, x.idx]));
  const { teams, cast } = await loadCast(d, id);
  const nameById = new Map(cast.map((c) => [c.id, c.name]));
  const owner = (
    await db(d)
      .prepare("SELECT source, step_idx, title, detail, blocker FROM owner_steps WHERE project_id = ? ORDER BY source = 'work', step_idx, created_at")
      .bind(id)
      .all<{ source: "plan" | "work"; step_idx: number | null; title: string; detail: string | null; blocker: number }>()
  ).results;

  const stepViews: StepView[] = steps.map((x) => {
    const r = rolesFor(d.env, x.kind);
    const maker = x.bucket === "model" ? makerFor(cast, x.team, r.maker) : undefined;
    return {
      idx: x.idx,
      team: x.team,
      makerName: maker?.name ?? null,
      checkerName: x.bucket === "model" ? (reviewerOf(cast)?.name ?? null) : null,
      title: x.title,
      detail: x.detail,
      check: x.check_text,
      kind: x.kind,
      bucket: x.bucket,
      status: x.status,
      rounds: x.rounds,
      maker: x.bucket === "model" ? `Model ${r.maker.role}` : "You",
      checker: x.bucket === "model" ? `Model ${r.checker.role}` : "-",
      artifact: x.artifact,
      checkerNotes: x.checker_notes,
      evidence: x.evidence,
    };
  });

  const eventViews: EventView[] = events.map((e) => ({
    id: e.id,
    stepIdx: e.step_id ? (idxById.get(e.step_id) ?? null) : null,
    actor: e.actor,
    model: e.model,
    action: e.action,
    startedAt: e.started_at,
    finishedAt: e.finished_at,
    tokensIn: e.tokens_in,
    tokensOut: e.tokens_out,
    costUsd: e.cost_usd,
    outcome: e.outcome,
    note: e.note,
    characterId: e.character_id,
    characterName: e.character_id ? (nameById.get(e.character_id) ?? null) : null,
    team: e.team,
    now: e.now_line,
    next: e.next_line,
    waitingOn: e.waiting_on,
    handoffFrom: e.handoff_from,
    handoffTo: e.handoff_to,
    handedOver: e.handed_over,
  }));

  return {
    id: p.id,
    status: p.status,
    createdAt: p.created_at,
    request: p.request,
    problem: p.problem && stripRoleLabels(p.problem),
    solution: p.solution && stripRoleLabels(p.solution),
    acceptance: (JSON.parse(p.acceptance_json ?? "[]") as string[]).map(stripRoleLabels),
    checklist: JSON.parse(p.checklist_json ?? "[]"),
    estimate: p.estimate_json ? JSON.parse(p.estimate_json) : null,
    capUsd: PRE_START.includes(p.status) ? p.preview_cap_usd : p.cap_usd,
    previewCapUsd: p.preview_cap_usd,
    projectCapUsd: p.cap_usd,
    spentUsd: p.spent_usd,
    summary: p.summary,
    escalation: p.escalation,
    resumePlan: resumePlan(d, p, steps),
    teams: teams.map((t) => ({ slug: t.slug, name: t.name, purpose: t.purpose })),
    characters: cast.map((c) => ({ id: c.id, name: c.name, role: c.role, team: c.team, model: c.model })),
    ownerSteps: owner.map((o) => ({ source: o.source, stepIdx: o.step_idx, title: o.title, detail: o.detail, blocker: Boolean(o.blocker) })),
    steps: stepViews,
    events: eventViews,
    idle: idleTime(p, events, now(d)),
  };
}

/**
 * Plain-language description of what Resume will do for a stopped project: which step reruns,
 * who runs it, and what is different this time.
 */
export function resumePlan(d: Deps, p: ProjectRow, steps: StepRow[]): string | null {
  if (p.status !== "escalated" && p.status !== "failed") return null;
  const s = settings(d.env);
  const why = p.escalation ?? "";
  const back = p.resume_status ?? "intake";
  const cap = PRE_START.includes(back) ? p.preview_cap_usd : p.cap_usd;
  const capLine = /dollar cap/i.test(why)
    ? ` It stopped at its $${cap.toFixed(2)} cap, so enter a higher cap or it will stop again at the same point.`
    : ` You can also enter a new cap (now $${cap.toFixed(2)}); leave it blank to keep it.`;

  if (back === "intake") return `Resume drafts the brief again from your request.${capLine}`;
  if (back === "planning" || back === "plan_review") {
    return `Resume has Model A write a new plan using the reviewer's last notes, and resets the plan's rejection count so it gets ${s.maxRounds} fresh tries.${capLine}`;
  }
  if (back === "final_check") {
    return `Resume reruns only the final sign-off: Model B checks every "Done means" item against the work already delivered. No steps are redone.${capLine}`;
  }
  const done = new Set(steps.filter((x) => x.status === "passed" || x.status === "external").map((x) => x.idx));
  const next = steps.filter(
    (x) => x.bucket === "model" && x.status !== "passed" && (JSON.parse(x.depends_json) as number[]).every((dep) => done.has(dep)),
  );
  if (!next.length) return `Resume continues solving from where it stopped.${capLine}`;
  const limitHit = /output limit/i.test(why);
  const lines = next.map((x) => {
    const r = rolesFor(d.env, x.kind);
    const name = `step ${x.idx} ("${x.title}")`;
    if (x.status === "failed") {
      const room = Math.max(s.retryMaxTokens, s.maxTokens).toLocaleString("en-US");
      return `Model ${r.maker.role} redoes ${name} using the checker's notes from its last failed check, with room for ${room} tokens${
        limitHit ? " (it ran out of room last time; if that happens again it gets one more try with double the room)" : ""
      }, then Model ${r.checker.role} checks it`;
    }
    if (x.status === "made") return `Model ${r.checker.role} checks ${name}, which is already written`;
    return `Model ${r.maker.role} makes ${name}, then Model ${r.checker.role} checks it`;
  });
  const reset = next.some((x) => x.rounds > 0) ? ` Failed-check counts reset, so each gets ${s.maxRounds} fresh tries.` : "";
  return `Resume picks up where it stopped: ${lines.join("; ")}. Steps that already passed are kept.${reset}${capLine}`;
}

/**
 * Idle = time a model spent waiting while the project was actively solving. Only periods in an
 * active status count: from the start of solving (or a resume) until the project stops
 * (escalated, failed or done). Busy time is the merged span of that model's calls.
 */
export function idleTime(
  p: Pick<ProjectRow, "solve_started_at" | "finished_at" | "status">,
  events: EventRow[],
  t: number,
): { A: number; B: number } {
  if (p.solve_started_at == null) return { A: 0, B: 0 };
  const start0 = p.solve_started_at;
  const sorted = events
    .filter((e) => (e.finished_at ?? e.started_at) >= start0)
    .sort((x, y) => x.started_at - y.started_at || x.id - y.id);

  // Active intervals: solving starts active; a stop marker (escalate, stopped, or a failed call
  // in older logs) closes the interval; a resume reopens it.
  const intervals: [number, number][] = [];
  let open: number | null = start0;
  for (const e of sorted) {
    const at = e.finished_at ?? e.started_at;
    const stop = e.action === "escalate" || e.action === "stopped" || (e.outcome === "error" && e.actor !== "user");
    if (stop && open !== null) {
      intervals.push([open, Math.max(open, at)]);
      open = null;
    } else if (e.action === "resume" && open === null) {
      open = e.started_at;
    }
  }
  if (open !== null) {
    const stillActive = ACTIVE_STATUSES.includes(p.status);
    const lastSeen = Math.max(open, ...sorted.map((e) => e.finished_at ?? e.started_at));
    const end = p.finished_at ?? (stillActive ? t : lastSeen);
    intervals.push([open, Math.max(open, end)]);
  }
  const activeMs = intervals.reduce((n, [a, b]) => n + (b - a), 0);

  const busy = (role: string) => {
    const spans = sorted
      .filter((e) => e.actor === role && e.finished_at && ["make", "check", "final_check"].includes(e.action))
      .flatMap((e) =>
        // Only the part of a call inside an active interval counts.
        intervals
          .map(([a, b]) => [Math.max(a, e.started_at), Math.min(b, e.finished_at!)] as [number, number])
          .filter(([x, y]) => y > x),
      )
      .sort((x, y) => x[0] - y[0]);
    let total = 0;
    let cur: [number, number] | null = null;
    for (const [s0, f] of spans) {
      if (cur && s0 <= cur[1]) cur[1] = Math.max(cur[1], f);
      else {
        if (cur) total += cur[1] - cur[0];
        cur = [s0, f];
      }
    }
    if (cur) total += cur[1] - cur[0];
    return total;
  };
  return { A: Math.max(0, activeMs - busy("A")), B: Math.max(0, activeMs - busy("B")) };
}
