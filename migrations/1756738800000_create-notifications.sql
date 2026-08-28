-- Up Migration

CREATE TABLE notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type       text NOT NULL,
  dedup_key  text NOT NULL,
  payload    jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Consumer получает сообщения at-least-once, поэтому одно и то же событие может
-- прийти дважды. Уникальный ключ делает вставку идемпотентной.
CREATE UNIQUE INDEX notifications_dedup_idx ON notifications (user_id, type, dedup_key);
CREATE INDEX notifications_user_created_idx ON notifications (user_id, created_at DESC);

-- Down Migration

DROP TABLE notifications;
