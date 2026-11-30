-- Data for the team view: teams, a small cast of characters, plain-language event lines,
-- explicit handoffs, and owner steps as first-class items. No UI depends on this yet beyond
-- simple lists.

ALTER TABLE steps ADD COLUMN team TEXT;               -- team slug; NULL for the person's own steps
ALTER TABLE steps ADD COLUMN owner_steps_json TEXT;   -- owner actions the maker listed for this step (latest attempt)

-- Teams chosen by the planner for this problem, only the ones needed.
CREATE TABLE teams (
  project_id TEXT NOT NULL REFERENCES projects(id),
  slug       TEXT NOT NULL,
  name       TEXT NOT NULL,
  purpose    TEXT,
  ord        INTEGER NOT NULL,
  PRIMARY KEY (project_id, slug)
);

-- The cast: a lead (multi-step jobs only), makers per team, one reviewer.
-- The reviewer belongs to no team; it is always the model that did not make the step, so its
-- model columns are NULL and each event records the model that actually played it.
CREATE TABLE characters (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  name       TEXT NOT NULL,
  role       TEXT NOT NULL,        -- lead | maker | reviewer
  team       TEXT,                 -- team slug, NULL for lead and reviewer
  provider   TEXT,
  model      TEXT,
  ord        INTEGER NOT NULL
);
CREATE INDEX characters_project ON characters(project_id);

-- Things only the person can do (send emails, create accounts, pay, sign).
CREATE TABLE owner_steps (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  source     TEXT NOT NULL,        -- plan (a user/blocker step) | work (listed by a maker in delivered work)
  step_idx   INTEGER,              -- the plan step it came from
  title      TEXT NOT NULL,
  detail     TEXT,
  blocker    INTEGER NOT NULL DEFAULT 0, -- needs a real person for legal, tax or registration matters
  created_at INTEGER NOT NULL
);
CREATE INDEX owner_steps_project ON owner_steps(project_id);

ALTER TABLE events ADD COLUMN character_id TEXT;
ALTER TABLE events ADD COLUMN team TEXT;
ALTER TABLE events ADD COLUMN now_line TEXT;      -- what is happening, in plain words
ALTER TABLE events ADD COLUMN next_line TEXT;     -- what happens next, where relevant
ALTER TABLE events ADD COLUMN waiting_on TEXT;    -- what it is waiting for, where relevant
ALTER TABLE events ADD COLUMN handoff_from TEXT;  -- team slug, or 'reviewer' / 'owner'
ALTER TABLE events ADD COLUMN handoff_to TEXT;    -- team slug, or 'reviewer' / 'final' / 'owner'
ALTER TABLE events ADD COLUMN handed_over TEXT;   -- what moved
