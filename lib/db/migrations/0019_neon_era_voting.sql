CREATE TABLE IF NOT EXISTS neon_era_poll (
  id integer PRIMARY KEY CHECK (id = 1),
  is_open boolean NOT NULL DEFAULT false
);
INSERT INTO neon_era_poll (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS neon_era_votes (
  voter_id uuid PRIMARY KEY REFERENCES users(id),
  full_name varchar(120) NOT NULL,
  project varchar(16) NOT NULL CHECK (project IN ('oasis','endosens','aquaventure','myelink','mirsad','awj','wathq')),
  created_at timestamptz NOT NULL DEFAULT now()
);
