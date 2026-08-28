-- Up Migration

CREATE TYPE gender AS ENUM ('male', 'female', 'other');
CREATE TYPE gender_preference AS ENUM ('male', 'female', 'everyone');

CREATE TABLE profiles (
  user_id       uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  display_name  text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 50),
  birth_date    date NOT NULL CHECK (birth_date > DATE '1900-01-01'),
  gender        gender NOT NULL,
  interested_in gender_preference NOT NULL,
  bio           text CHECK (length(bio) <= 500),
  latitude      double precision CHECK (latitude BETWEEN -90 AND 90),
  longitude     double precision CHECK (longitude BETWEEN -180 AND 180),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Down Migration

DROP TABLE profiles;
DROP TYPE gender_preference;
DROP TYPE gender;
