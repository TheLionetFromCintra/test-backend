/**
 * Коды ошибок Postgres, которые означают «данные некорректны в принципе»:
 * повторная попытка с тем же payload обречена. Всё остальное (обрыв связи,
 * дедлок, недоступность базы) считаем временным и ретраим.
 */
const PERMANENT_CODES = new Set([
  '23502', // not_null_violation
  '23503', // foreign_key_violation
  '23514', // check_violation
  '22P02', // invalid_text_representation
  '22001', // string_data_right_truncation
]);

export const isPermanentDataError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }

  const { code } = error;

  return typeof code === 'string' && PERMANENT_CODES.has(code);
};
