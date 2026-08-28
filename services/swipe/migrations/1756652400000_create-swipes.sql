-- Up Migration

-- Внешних ключей на users здесь нет и быть не может: таблица users живёт в базе
-- другого сервиса. Ссылочную целостность между сервисами база больше не гарантирует —
-- это цена автономии, и следить за ней теперь обязано приложение.
CREATE TABLE swipes (
  user_a     uuid NOT NULL,
  user_b     uuid NOT NULL,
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
