---
name: agy-usage
description: Просмотреть лимиты Antigravity через agy CLI или окно плагина bb.
---

Показывай остатки через `agy usage --json` или окно «Лимиты Antigravity» в bb. Не вызывай внутренние квотные эндпоинты напрямую. Плагин запускает `~/.local/bin/agy usage --json` для основного аккаунта и `~/Agents/agyw-runtime/node_modules/.bin/agyw exec second usage --json` и `~/Agents/agyw-runtime/node_modules/.bin/agyw exec third usage --json` для второго и третьего аккаунтов на машине сервера bb. Успешные ответы кешируются не более минуты; ошибки отображаются отдельно. Убедись, что пользователь вошёл в нужный профиль agy, если запрос не работает.
