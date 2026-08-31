-- Up Migration

-- Потолок задаётся конфигом MAX_PHOTOS_PER_USER: схеме остаётся осмысленность
-- позиции, а количество держит UNIQUE (user_id, position) плюс проверка в коде.
ALTER TABLE profile_photos
  DROP CONSTRAINT profile_photos_position_check,
  ADD CONSTRAINT profile_photos_position_check CHECK (position >= 0);

-- Down Migration

ALTER TABLE profile_photos
  DROP CONSTRAINT profile_photos_position_check,
  ADD CONSTRAINT profile_photos_position_check CHECK (position BETWEEN 0 AND 5);
