PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY,email TEXT NOT NULL UNIQUE,salt TEXT NOT NULL,hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,account INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);

CREATE TABLE IF NOT EXISTS salons (
  id INTEGER PRIMARY KEY,
  owner INTEGER NOT NULL REFERENCES accounts(id),
  name TEXT NOT NULL,
  address TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS salons_owner ON salons(owner);
CREATE TABLE IF NOT EXISTS business_profiles (
  account INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS openings(
 id INTEGER PRIMARY KEY, salon INTEGER NOT NULL REFERENCES salons(id),
 service TEXT NOT NULL, master TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL, price INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS opening_staff ON openings(salon,master,starts);
CREATE TABLE IF NOT EXISTS visits(
 id INTEGER PRIMARY KEY, opening INTEGER NOT NULL REFERENCES openings(id), client INTEGER NOT NULL REFERENCES accounts(id),
 status TEXT NOT NULL CHECK(status IN ('pending','confirmed','declined','cancelled')), expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS visits_opening ON visits(opening,status);
CREATE TABLE IF NOT EXISTS resets(token TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS closed_openings(
 opening INTEGER PRIMARY KEY REFERENCES openings(id)
);
