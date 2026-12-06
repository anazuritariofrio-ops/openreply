# Mis mejoras sobre OpenReply

Este archivo lista todo lo que se ha cambiado respecto al OpenReply original
(github.com/diwenne/openreply). Si un día actualizas OpenReply, usa esta lista
para volver a aplicar cada mejora. En el código, cada cambio lleva el
comentario `MEJORA (MEJORAS.md)`, así que se encuentra buscando ese texto.

Hay una copia de este archivo en la carpeta "Mi sistema DM", fuera del
programa, por si se pierde la del repositorio.

---

## Mejora 1 — Pantalla de Contactos y descarga en Excel

**Qué hace**

- Nueva opción **Contactos** en el menú. Muestra una fila por persona que ha
  comentado una palabra clave o ha escrito por DM a una campaña: usuario,
  campañas, palabras clave, último mensaje, interacciones, DMs enviados, clics
  en enlaces, primera y última interacción. Tiene buscador.
- Botón **Descargar Excel**: baja un archivo `contactos-AAAA-MM-DD.xlsx` con
  la misma lista (respeta lo que hayas escrito en el buscador).
- En cada campaña, interruptor **"guardar a estas personas en Contactos"**
  (encendido por defecto). Si lo apagas, la gente de esa campaña no sale en
  Contactos ni en el Excel. No borra nada: si lo vuelves a encender, vuelven.

**Normas de Instagram**: esta mejora no envía ningún mensaje. Solo ordena los
datos que OpenReply ya guardaba en el registro de DMs.

**Archivos nuevos**

- `lib/contacts/contacts.ts` — agrupa el registro de DMs por persona.
- `lib/contacts/excel.ts` — crea el Excel. Los textos que empiezan por
  `= + - @` llevan un apóstrofo delante para que Excel no los ejecute como
  fórmula (protección contra "inyección de fórmulas").
- `app/api/contacts/route.ts` — lista de contactos para la pantalla.
- `app/api/contacts/export/route.ts` — descarga del Excel.
- `app/(dashboard)/contacts/page.tsx` — la pantalla Contactos.
- `prisma/migrations/20261207120000_automation_save_contacts/migration.sql` —
  añade la columna `saveContacts` (por defecto `true`) a la tabla
  `Automation`. Vercel la aplica sola al desplegar.
- `__tests__/contacts.test.ts` — pruebas automáticas.

**Archivos modificados**

- `prisma/schema.prisma` — campo `saveContacts` en el modelo `Automation`.
- `app/api/automations/route.ts` — acepta `saveContacts` al crear y editar.
- `components/campaign-builder.tsx` — el interruptor en cada campaña.
- `components/sidebar.tsx` — opción "Contacts" en el menú.
- `components/top-bar.tsx` — título de la página.
- `lib/i18n/es.json`, `pt-BR.json`, `ru.json`, `zh-TW.json` — textos nuevos.
- `package.json` / `package-lock.json` — nueva dependencia `exceljs`.

**Cómo volver a aplicarla tras actualizar OpenReply**: copiar los archivos
nuevos, repetir los cambios marcados con `MEJORA (MEJORAS.md)`, ejecutar
`npm install exceljs` y comprobar con `npm run typecheck` y `npm test`.

---

## Mejora 2 — Preguntas en cada campaña (recoger datos)

**Qué hace**

- En cada campaña, interruptor **"hacer preguntas para recoger datos"**. Se
  escriben hasta 10 preguntas y, si quieres, un mensaje final de
  agradecimiento. `{username}` pone el nombre de la persona.
- Las respuestas salen en **Contactos** (columna "Respuestas" y el estado:
  Respondiendo / Completadas / Cerrada a las 24 h) y en el **Excel** (una
  columna por pregunta). El buscador también busca en las respuestas.

**Normas de Instagram (cómo las respeta)**

- La **primera pregunta** nunca va en un mensaje extra:
  - si la campaña manda el enlace directamente al comentar (sin botón de
    apertura), la pregunta va **pegada al final de ese primer DM**;
  - si la persona pulsó un botón o escribió por DM, va justo después del
    enlace (Instagram ya permite escribirle porque ella acaba de actuar).
- Cada **pregunta siguiente** se envía solo como respuesta a lo que la
  persona escribe.
- **Cierre a las 24 horas**: si no responde en 24 h desde su última
  respuesta o clic, la conversación se cierra. Lo que escriba después se
  trata como un mensaje normal (no se guarda como respuesta).
- A quien ya respondió todo no se le vuelve a preguntar. A quien dejó la
  conversación a medias se le vuelve a empezar desde la primera pregunta la
  próxima vez que comente o pulse el botón.
- Mientras una conversación está abierta, lo que la persona escribe se
  guarda como respuesta y no dispara campañas por palabra clave.
- Si la campaña tiene "seguir para recibir el enlace" y la persona aún no
  sigue, la primera pregunta espera a que reciba el enlace.

**Archivos nuevos**

- `lib/questions/conversation.ts` — abrir conversación, guardar respuestas,
  cierre a las 24 h.
- `lib/questions/limits.ts` — máximo 10 preguntas de 600 caracteres.
- `prisma/migrations/20261208120000_question_conversations/migration.sql` —
  columnas `questionsEnabled`, `questions`, `questionsThanksMessage` en
  `Automation`, y tablas `QuestionConversation` y `QuestionAnswer`.
- `__tests__/questions.test.ts` — pruebas.

**Archivos modificados**

- `prisma/schema.prisma` — campos y modelos nuevos.
- `lib/queue/dm-worker.ts` — pregunta dentro del primer DM, después del
  enlace (botón y DM) y respuesta a cada mensaje (`handleQuestionAnswer`,
  `askFirstQuestion`).
- `app/api/automations/route.ts` — acepta las preguntas.
- `components/campaign-builder.tsx` — sección de preguntas.
- `lib/contacts/contacts.ts`, `lib/contacts/excel.ts`,
  `app/api/contacts/export/route.ts`, `app/(dashboard)/contacts/page.tsx` —
  respuestas en Contactos y Excel.
- `lib/i18n/*.json` — textos nuevos.
- `__tests__/dm-worker.test.ts`, `__tests__/contacts.test.ts` — pruebas.

**Importante al actualizar OpenReply**: el worker de Oracle también usa esta
mejora (es quien manda las preguntas), así que después de reaplicarla hay que
reiniciarlo, no solo Vercel.

---

## Arreglo — Botones del mensaje de apertura y de "seguir"

**Problema**: al pulsar un botón (por ejemplo "QUIERO LA PLANTILLA" o
"Siguiendo") no pasaba nada. OpenReply solo pedía a Instagram los avisos de
`comments` y `messages`, y los toques de botón llegan en otro aviso
(`messaging_postbacks`).

**Arreglo**

- En Meta (developers.facebook.com → tu app → Casos de uso → API de
  Instagram → API setup with Unified login → 3. Configurar webhooks) se
  activaron `messaging_postbacks` (y opcionalmente `messaging_seen`).
- En la cuenta de Instagram se activaron los mismos avisos (2026-12-06).
- `lib/meta/client.ts` — al conectar una cuenta ahora pide `comments`,
  `messages`, `messaging_postbacks` y `messaging_seen`, para que no se pierda
  si un día vuelves a conectar la cuenta.

**Al actualizar OpenReply**: comprobar si el original ya pide
`messaging_postbacks`; si no, repetir el cambio en `lib/meta/client.ts`.
