# Tinder Backend

Учебный бэкенд приложения знакомств: Node.js + TypeScript + Fastify, Postgres, Redis, Kafka.

## Что реализовано

- **auth** — регистрация и вход, argon2id для паролей, JWT
- **profile** — анкета, предпочтения, координаты
- **deck** — колода кандидатов: keyset-выборка из Postgres, готовые карточки в Redis
- **swipe** — свайпы и совпадения, пара решений в одной строке (защита от гонок)
- **outbox** — события пишутся в БД одной транзакцией со свайпом
- **notification** — уведомления о совпадениях через Kafka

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

В `.env` замените `JWT_SECRET` на собственный:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Дальше три процесса, каждый в своём терминале:

```bash
npm run dev
```

```bash
npm run outbox
```

```bash
npm run worker
```

- `dev` — HTTP API на `http://localhost:3000`
- `outbox` — публикует события из таблицы `outbox` в Kafka
- `worker` — читает Kafka и создаёт уведомления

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
src/
  server.ts               точка входа API
  outbox-publisher.ts     точка входа публикатора
  notification-worker.ts  точка входа воркера уведомлений
  app.ts                  сборка Fastify-приложения
  config/                 переменные окружения
  db/                     пул Postgres, Redis, транзакции
  kafka/                  клиент, продюсер, схемы событий
  lib/                    общие утилиты
  modules/                бизнес-модули (routes → service → repository)
migrations/               SQL-миграции
scripts/                  сидер и демонстрации
```
