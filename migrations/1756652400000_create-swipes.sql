-- Up Migration

CREATE TABLE swipes (
  user_a     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  user_b     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  decision_a boolean,
  decision_b boolean,
  matched_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_a, user_b),
  CONSTRAINT swipes_pair_order_check CHECK (user_a < user_b)
);

CREATE INDEX swipes_user_b_idx ON swipes (user_b, user_a);

-- Down Migration

DROP TABLE swipes;
