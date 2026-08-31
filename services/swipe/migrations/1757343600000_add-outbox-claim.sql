-- Up Migration

-- Взятые строки помечаются, а протухший claimed_at возвращает их в работу.
ALTER TABLE outbox ADD COLUMN claimed_at timestamptz;

-- Down Migration

ALTER TABLE outbox DROP COLUMN claimed_at;
