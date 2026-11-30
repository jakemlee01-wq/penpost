/**
 * The team view's cast and teams. Pure functions only (no database), so they're easy to test.
 *
 * Depth scales with the problem: a one-step job gets one team and one maker (plus the reviewer
 * that always checks), a multi-step job gets a lead, a maker per team and the reviewer.
 * Every name here is a fixed label for a real role; nothing in the activity feed is invented.
 */
import type { ModelConfig } from "./models";

export const LEAD_NAME = "Morgan";
export const REVIEWER_NAME = "Quinn";
export const MAKER_NAMES = ["Ada", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hana", "Ivo", "Jun", "Kai", "Lena"];

export interface TeamDef {
  slug: string;
  name: string;
  purpose: string | null;
  ord: number;
}

export interface Character {
  id: string;
  name: string;
  role: "lead" | "maker" | "reviewer";
  team: string | null;
  provider: string | null;
  model: string | null;
  ord: number;
}

export interface CastStep {
  idx: number;
  bucket: string;
  team: string | null;
  maker: ModelConfig;
}

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "team"
  );
}

/**
 * Normalise the planner's teams and each step's team. Unknown team names on steps become teams;
 * a model step with no team joins the first team. The person's own steps have no team.
 */
export function resolveTeams(
  declared: { name?: unknown; purpose?: unknown }[],
  steps: { bucket: string; team?: unknown }[],
): { teams: TeamDef[]; stepTeams: (string | null)[] } {
  const teams: TeamDef[] = [];
  const add = (name: string, purpose: string | null) => {
    const clean = name.trim().slice(0, 60);
    if (!clean) return null;
    const slug = slugify(clean);
    if (!teams.some((t) => t.slug === slug)) teams.push({ slug, name: clean, purpose, ord: teams.length });
    return slug;
  };
  for (const t of declared) if (typeof t?.name === "string") add(t.name, typeof t.purpose === "string" ? t.purpose.slice(0, 300) : null);
  const stepTeams = steps.map((s) => {
    if (s.bucket !== "model") return null;
    if (typeof s.team === "string" && s.team.trim()) return add(s.team, null);
    return null;
  });
  // Model steps the planner left without a team join the first team (created if needed).
  if (stepTeams.some((t, i) => t === null && steps[i].bucket === "model")) {
    const first = teams[0]?.slug ?? add("Core team", null)!;
    steps.forEach((s, i) => {
      if (s.bucket === "model" && stepTeams[i] === null) stepTeams[i] = first;
    });
  }
  // Keep only teams that actually have work.
  const used = new Set(stepTeams.filter(Boolean));
  const kept = teams.filter((t) => used.has(t.slug)).map((t, ord) => ({ ...t, ord }));
  return { teams: kept, stepTeams };
}

/** Rule: any job with two or more model steps uses at least two teams. */
export function needsMoreTeams(stepTeams: (string | null)[], buckets: string[]): boolean {
  const modelTeams = stepTeams.filter((t, i) => buckets[i] === "model" && t);
  return modelTeams.length >= 2 && new Set(modelTeams).size < 2;
}

/**
 * Build the cast for a plan. Makers: one per team per model that makes steps in that team.
 * Lead: only for multi-step jobs, played by Model A (the planner). Reviewer: always one, no team.
 */
export function buildCast(teams: TeamDef[], steps: CastStep[], planner: ModelConfig, newId: () => string): Character[] {
  const cast: Character[] = [];
  const modelSteps = steps.filter((s) => s.bucket === "model");
  if (modelSteps.length >= 2) {
    cast.push({ id: newId(), name: LEAD_NAME, role: "lead", team: null, provider: planner.provider, model: planner.model, ord: cast.length });
  }
  let n = 0;
  for (const t of teams) {
    const makers = new Map<string, ModelConfig>();
    for (const s of modelSteps.filter((x) => x.team === t.slug)) makers.set(`${s.maker.provider}:${s.maker.model}`, s.maker);
    for (const m of makers.values()) {
      const name = MAKER_NAMES[n % MAKER_NAMES.length] + (n >= MAKER_NAMES.length ? ` ${Math.floor(n / MAKER_NAMES.length) + 1}` : "");
      n++;
      cast.push({ id: newId(), name, role: "maker", team: t.slug, provider: m.provider, model: m.model, ord: cast.length });
    }
  }
  cast.push({ id: newId(), name: REVIEWER_NAME, role: "reviewer", team: null, provider: null, model: null, ord: cast.length });
  return cast;
}

export function makerFor(cast: Character[], team: string | null, maker: ModelConfig): Character | undefined {
  return (
    cast.find((c) => c.role === "maker" && c.team === team && c.model === maker.model) ??
    cast.find((c) => c.role === "maker" && c.team === team)
  );
}

export const reviewerOf = (cast: Character[]) => cast.find((c) => c.role === "reviewer");
export const leadOf = (cast: Character[]) => cast.find((c) => c.role === "lead");

/** "the Research team" for lines; falls back to "the team". */
export function teamLabel(teams: TeamDef[], slug: string | null): string {
  const t = teams.find((x) => x.slug === slug);
  return t ? `the ${t.name} team` : "the team";
}
