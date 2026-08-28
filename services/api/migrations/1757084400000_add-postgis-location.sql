-- Up Migration

CREATE EXTENSION IF NOT EXISTS postgis;

-- Генерируемая колонка: точка всегда согласована с latitude/longitude, INSERT её не трогает.
ALTER TABLE profiles
  ADD COLUMN location geography(Point, 4326) GENERATED ALWAYS AS (
    CASE
      WHEN latitude IS NOT NULL AND longitude IS NOT NULL
      THEN ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
    END
  ) STORED;

CREATE INDEX profiles_location_idx ON profiles USING GIST (location);

-- Down Migration

DROP INDEX profiles_location_idx;
ALTER TABLE profiles DROP COLUMN location;
