CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site TEXT NOT NULL,          -- 'launch' (Version A) or 'vision' (Version B)
  kind TEXT NOT NULL,          -- 'contact' or 'newsletter'
  name TEXT, email TEXT NOT NULL, organization TEXT, branch TEXT, message TEXT, page TEXT,
  created_at TEXT NOT NULL
);
