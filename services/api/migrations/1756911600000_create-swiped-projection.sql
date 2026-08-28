-- Up Migration

-- Проекция свайпов из Kafka: таблица swipes живёт в базе другого сервиса.
CREATE TABLE swiped_profiles (
  viewer_id uuid NOT NULL,
  target_id uuid NOT NULL,
  swiped_at timestamptz NOT NULL,
  PRIMARY KEY (viewer_id, target_id)
);

-- Down Migration

DROP TABLE swiped_profiles;
