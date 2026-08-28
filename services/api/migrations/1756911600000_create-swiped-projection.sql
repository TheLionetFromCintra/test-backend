-- Up Migration

-- Локальная копия факта «этот юзер уже видел того»: сервис колоды больше не может
-- заглянуть в таблицу swipes чужого сервиса, поэтому строит проекцию из событий Kafka.
-- Данные дублируются намеренно — это плата за автономию сервисов.
CREATE TABLE swiped_profiles (
  viewer_id uuid NOT NULL,
  target_id uuid NOT NULL,
  swiped_at timestamptz NOT NULL,
  PRIMARY KEY (viewer_id, target_id)
);

-- Down Migration

DROP TABLE swiped_profiles;
