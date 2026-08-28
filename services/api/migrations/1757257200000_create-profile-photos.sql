-- Up Migration

CREATE TABLE profile_photos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  storage_key text NOT NULL UNIQUE,
  position    smallint NOT NULL,
  width       integer NOT NULL,
  height      integer NOT NULL,
  bytes       integer NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profile_photos_position_check CHECK (position BETWEEN 0 AND 5),
  UNIQUE (user_id, position)
);

CREATE INDEX profile_photos_user_idx ON profile_photos (user_id, position);

-- Down Migration

DROP TABLE profile_photos;
