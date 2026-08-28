-- Up Migration

CREATE INDEX profiles_deck_idx
  ON profiles (gender, interested_in, latitude, longitude, birth_date);

-- Down Migration

DROP INDEX profiles_deck_idx;
