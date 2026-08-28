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

## Запуск целиком в Docker

```bash
cp .env.example .env
```

Замените `JWT_SECRET` на собственный:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Дальше одна команда поднимает инфраструктуру и все сервисы, применяет миграции
и создаёт топики Kafka:

```bash
docker compose up -d --build --wait
```

API — на `http://localhost:3000`, сервис свайпов — на `http://localhost:3001`.

Остановить:

```bash
docker compose down
```

Добавьте `-v`, чтобы стереть и данные.

## Запуск для разработки

Инфраструктура в Docker, сервисы — локально с hot reload:

```bash
docker compose up -d postgres swipe-postgres redis kafka kafka-init
npm install
npm run migrate:up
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

## Пополнение колоды

Колода дособирается заранее: когда после выдачи в запасе остаётся меньше 30
карточек, сборка запускается в фоне и ответ её не ждёт. Синхронная пересборка
случается только если кеш пуст.

Одновременные запросы не собирают один батч дважды — сборку защищает лок в Redis
(`SET NX EX`), а не получившие лок ждут, пока его владелец наполнит кеш.

## Мёртвые очереди

Сообщение, которое невозможно обработать — не проходит схему или падает на
постоянной ошибке данных, — уезжает в отдельный топик `<исходный топик>-dlq`
вместе с причиной и координатами оригинала. Так одно плохое сообщение не
блокирует партицию, но и не теряется: его можно разобрать и переиграть.

```bash
docker exec tinder-kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic match-created-dlq --from-beginning
```

Временные сбои (база недоступна, дедлок) в DLQ не попадают — они пробрасываются,
и Kafka повторяет доставку.

## Очистка outbox

Публикатор раз в час удаляет опубликованные события старше семи дней — пачками
по 1000 строк, чтобы не держать долгую блокировку. Неопубликованные не трогаются
никогда.

| Переменная                   | По умолчанию |
| ---------------------------- | ------------ |
| `OUTBOX_RETENTION_DAYS`      | 7            |
| `OUTBOX_CLEANUP_INTERVAL_MS` | 3600000      |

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

Без них колода будет пустой.

## Проверки

```bash
npm run check
```

Прогоняет typecheck, ESLint, Prettier и юнит-тесты. То же самое гоняет CI на
каждый push и pull request, плюс поднимает весь стек и прогоняет Postman-коллекцию.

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
