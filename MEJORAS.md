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
