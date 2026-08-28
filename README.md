# Tinder Backend

Учебный бэкенд приложения знакомств: Node.js + TypeScript + Fastify, Postgres, Redis, Kafka.

## Сервисы

Монорепа на npm workspaces, три независимых сервиса и общий пакет.

| Сервис                  | Порт | База            | Что делает                                           |
| ----------------------- | ---- | --------------- | ---------------------------------------------------- |
| `@tinder/api`           | 3000 | `tinder`        | auth, профили, колода, чтение уведомлений            |
| `@tinder/swipe`         | 3001 | `tinder_swipes` | свайпы, совпадения, публикатор outbox                |
| `@tinder/notifications` | —    | `tinder`        | воркер: Kafka → уведомления                          |
| `@tinder/shared`        | —    | —               | общий код: пул БД, логгер, ошибки, контракты событий |

Сервисы не ходят в чужие базы. Всё межсервисное взаимодействие — через Kafka:

- `swipe-recorded` — каждый свайп; API строит из него локальную проекцию
  `swiped_profiles`, чтобы не показывать в колоде уже просмотренных
- `match-created` — совпадение; воркер уведомлений создаёт запись и «отправляет» пуш

JWT проверяют оба HTTP-сервиса одним общим секретом — обращаться к auth за
валидацией токена не нужно.

## Требования

- Node.js 22+
- Docker

## Запуск

```bash
docker compose up -d
npm install
cp .env.example .env
npm run migrate:up
```

Миграции применяются к обеим базам: каждый сервис мигрирует только свою.

В `.env` замените `JWT_SECRET` на собственный:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Дальше четыре процесса, каждый в своём терминале:

```bash
npm run dev
```

```bash
npm run swipe
```

```bash
npm run outbox
```

```bash
npm run worker
```

- `dev` — API на `http://localhost:3000`
- `swipe` — сервис свайпов на `http://localhost:3001`
- `outbox` — публикует события свайп-сервиса в Kafka
- `worker` — читает Kafka и создаёт уведомления

Топики создаются автоматически при первом запуске; если нужно вручную:

```bash
docker exec tinder-kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic swipe-recorded --partitions 3 --replication-factor 1
```

## Лимиты запросов

Счётчики живут в Redis, поэтому лимит общий для всех инстансов сервиса. Ключ —
пара «IP + владелец токена»: только по IP душило бы всех за одним NAT, только по
токену обходилось бы выпуском нового.

| Что                             | Лимит по умолчанию | Переменная                      |
| ------------------------------- | ------------------ | ------------------------------- |
| Любой запрос к API              | 300 / мин          | `API_RATE_LIMIT_MAX`            |
| `/auth/login`, `/auth/register` | 10 / 15 мин        | `AUTH_RATE_LIMIT_MAX`           |
| Любой запрос к swipe            | 300 / мин          | `SWIPE_RATE_LIMIT_MAX`          |
| `POST /swipes`                  | 120 / мин          | `SWIPE_ENDPOINT_RATE_LIMIT_MAX` |

При превышении — `429` с телом `{ error: { code: "RATE_LIMITED" } }` и заголовком
`retry-after`.

## Тестовые данные

```bash
npm run seed 50000
```

## Проверки

```bash
npm run check
```

Прогоняет typecheck, ESLint, Prettier и юнит-тесты.

```bash
npm run test:api
```

API-тесты Postman-коллекции через Newman (нужен запущенный сервер).

```bash
npm run demo:race
```

Демонстрация состояния гонки при одновременных встречных лайках: наивная схема
теряет совпадения, схема с парой в одной строке — нет.

## Postman

Коллекция и окружение лежат в `postman/`. Импортируйте оба файла и выберите
окружение **Tinder Local** — токен из `/auth/register` подставляется автоматически.

## Структура

```
packages/shared/          общий код и контракты событий
services/
  api/
    migrations/           users, profiles, notifications, swiped_profiles
    src/
      server.ts           точка входа
      swipe-projection.ts консьюмер swipe-recorded
      modules/            auth, profile, deck, notification
  swipe/
    migrations/           swipes, outbox
    src/
      server.ts           точка входа HTTP
      outbox-publisher.ts точка входа публикатора
      modules/            swipe, outbox
  notifications/
    src/worker.ts         консьюмер match-created
```

Внутри каждого модуля слои идут сверху вниз: `routes` → `service` → `repository`.
