-- Up Migration

ALTER TABLE profiles
  ADD COLUMN min_age          smallint NOT NULL DEFAULT 18,
  ADD COLUMN max_age          smallint NOT NULL DEFAULT 100,
  ADD COLUMN search_radius_km smallint NOT NULL DEFAULT 50;

ALTER TABLE profiles
  ADD CONSTRAINT profiles_min_age_check CHECK (min_age >= 18),
  ADD CONSTRAINT profiles_max_age_check CHECK (max_age <= 100),
  ADD CONSTRAINT profiles_age_range_check CHECK (min_age <= max_age),
  ADD CONSTRAINT profiles_search_radius_check CHECK (search_radius_km BETWEEN 1 AND 500);

-- Down Migration

ALTER TABLE profiles
  DROP COLUMN min_age,
  DROP COLUMN max_age,
  DROP COLUMN search_radius_km;
