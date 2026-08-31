-- Up Migration

-- Отправка в Kafka вынесена из транзакции: строки сначала помечаются взятыми,
-- а протухший claimed_at возвращает их в работу, если публикатор умер на полпути.
ALTER TABLE outbox ADD COLUMN claimed_at timestamptz;

-- Down Migration

ALTER TABLE outbox DROP COLUMN claimed_at;
