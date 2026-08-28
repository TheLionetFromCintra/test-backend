-- Up Migration

-- btree_gist позволяет держать в одном GiST-индексе и обычные колонки, и геометрию.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE INDEX profiles_geo_deck_idx ON profiles USING GIST (gender, interested_in, location);

DROP INDEX profiles_deck_idx;
CREATE INDEX profiles_deck_idx ON profiles (gender, interested_in, birth_date);

-- Down Migration

DROP INDEX profiles_geo_deck_idx;
DROP INDEX profiles_deck_idx;
CREATE INDEX profiles_deck_idx ON profiles (gender, interested_in, latitude, longitude, birth_date);
