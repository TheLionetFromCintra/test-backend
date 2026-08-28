-- Up Migration

CREATE TABLE outbox (
  id           bigserial PRIMARY KEY,
  topic        text NOT NULL,
  message_key  text NOT NULL,
  payload      jsonb NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  attempts     integer NOT NULL DEFAULT 0,
  last_error   text
);

-- Частичный индекс: публикатору интересны только неопубликованные записи, а их
-- всегда мало. Опубликованные строки в индекс не попадают, поэтому он остаётся
-- крошечным даже когда в таблице миллионы записей.
CREATE INDEX outbox_unpublished_idx ON outbox (id) WHERE published_at IS NULL;

-- Down Migration

DROP TABLE outbox;
