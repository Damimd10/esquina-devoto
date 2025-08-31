# Esquina Devoto — Roadmap & Setup (Supabase Auth)

Proyecto: app móvil (Expo React Native) + API (NestJS + Prisma + Postgres) + Admin (Next.js), en monorepo Turborepo/pnpm.  
Decisiones confirmadas: **Auth = Supabase**, **admin puede operar múltiples colegios**, **catálogo global con overrides por colegio**.  
Puertos acordados: **DB 65432**, **API 43001**, **pgAdmin 46000**.

---

## Índice
1. [Infra & Variables de Entorno](#infra--variables-de-entorno)
2. [Roadmap por Sprints (detallado)](#roadmap-por-sprints-detallado)
3. [Definiciones clave (cap & geobound)](#definiciones-clave-cap--geobound)
4. [Correr la app móvil en Mac (simuladores)](#correr-la-app-móvil-en-mac-simuladores)
5. [Pruebas rápidas (curl & flujos)](#pruebas-rápidas-curl--flujos)
6. [Troubleshooting](#troubleshooting)

---

## Infra & Variables de Entorno

### Estructura (resumen)
```
esquina-devoto/
  apps/
    api/       # NestJS + Prisma
    mobile/    # Expo RN
    admin/     # Next.js (dashboard)
  packages/
    types/ schemas/ api-client/
  infrastructure/
    docker-compose.yml  # Postgres/pgAdmin
```

### Docker Compose (puertos altos)
`infrastructure/docker-compose.yml`:
```yaml
version: "3.8"
services:
  db:
    image: postgres:16
    restart: unless-stopped
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: esquina_devoto
    ports:
      - "65432:5432"   # host:container (puerto alto)
    volumes:
      - pgdata:/var/lib/postgresql/data

  pgadmin:
    image: dpage/pgadmin4:8.12
    restart: unless-stopped
    environment:
      PGADMIN_DEFAULT_EMAIL: admin@local.test
      PGADMIN_DEFAULT_PASSWORD: admin
    ports:
      - "46000:80"
    depends_on:
      - db

volumes:
  pgdata:
```
Levantar DB:
```bash
docker compose -f infrastructure/docker-compose.yml up -d
```

### Variables de entorno

**apps/api/.env**
```
DATABASE_URL="postgresql://postgres:postgres@localhost:65432/esquina_devoto"
PORT=43001
QR_TOKEN_SECRET="dev-qr-secret"
# Supabase
SUPABASE_URL="https://<tu-proyecto>.supabase.co"
SUPABASE_JWT_SECRET="<Settings > API > JWT secret>"
```

**apps/mobile/.env** (Expo — visibles en cliente)
```
EXPO_PUBLIC_API_BASE_URL="http://<TU-IP-LAN>:43001/v1"
EXPO_PUBLIC_SUPABASE_URL="https://<tu-proyecto>.supabase.co"
EXPO_PUBLIC_SUPABASE_ANON_KEY="<Settings > API > anon public>"
```
> iOS simulador acepta `http://localhost:43001/v1`. Android emulador usa `http://10.0.2.2:43001/v1`. Dispositivo físico: usar **IP LAN** de tu Mac.

**apps/admin/.env.local**
```
NEXT_PUBLIC_API_BASE_URL="http://localhost:43001/v1"
```

---

## Roadmap por Sprints (detallado)

> Cada sprint trae Objetivos, Tareas concretas, Criterios de Aceptación (DoD) y Pruebas mínimas.

### Sprint 0 — Base monorepo & infraestructura
**Objetivo**: compilar/correr dev, DB arriba, API responde, mobile consume.

**Tareas**
- Turborepo/pnpm workspaces; carpetas `apps/*`, `packages/*`, `infrastructure/`.
- Docker Compose de Postgres/pgAdmin (puertos altos configurados).
- Prisma schema (back-relations correctos) + migraciones.
- Endpoints base: `GET /v1/health`, `GET /v1/promotions` (mock o seed).
- Mobile: pantalla demo que llama al endpoint.

**DoD**
- `docker compose up -d` ok; `pnpm --filter api prisma migrate dev` ok.
- `curl http://localhost:43001/v1/promotions` → 200 JSON.
- Mobile muestra algo proveniente de la API.
y
**Pruebas**
```bash
curl http://localhost:43001/v1/promotions
```

---

### Sprint 1 — Supabase Auth (cliente + API)
**Objetivo**: login/signup con Supabase en RN, backend valida JWT y upsertea usuario.

**Tareas**
- Mobile: `@supabase/supabase-js`; pantallas `AuthScreen`, `ProfileGate`; sesión persistida por el cliente.
- API (Nest): guard `SupabaseAuthGuard` que verifica `Authorization: Bearer <jwt>` con `SUPABASE_JWT_SECRET` vía `jose`.
- `@CurrentUser()` decorator: extraer `sub` (uid supabase) y `email` del claim.
- Upsert de `User` al primer request autenticado (mapear `supabaseUid`→`User.id` o guardar `supabaseId` en tabla).

**DoD**
- Sin token → 401; con token → 200.
- Al loguearte por primera vez, se crea tu fila en `User`.

**Pruebas**
- RN: signup → `GET /v1/me` devuelve perfil.

---

### Sprint 2 — Perfil & selección de colegio
**Objetivo**: elegir y persistir `schoolId` en el perfil.

**Tareas**
- API: `GET /v1/schools`; `PATCH /v1/me { schoolId }` con auth.
- Mobile: pantalla “Seleccionar colegio” tras login si `me.schoolId` es null; `useQuery`/`useMutation`.

**DoD**
- `User.schoolId` cambia al seleccionar.

**Pruebas**
- Cambias de colegio; `GET /v1/me` lo refleja.

---

### Sprint 3 — Promociones (globales + por colegio)
**Objetivo**: listar promos visibles al usuario (global + específicas por `schoolId`).
**Tareas**
- API: `GET /v1/promotions?schoolId=<id>` con regla: `(promo.schoolId = id) OR (promo.schoolId IS NULL)` más `startsAt/endsAt`.
- Mobile: listado/detalle; filtra por `me.schoolId`.
- Admin (solo lectura): tabla con promos.

**DoD**
- Usuario ve las promos correctas según su `schoolId`.

**Pruebas**
- Seeds con 1 global y 1 específica; verificar visibilidad.

---

### Sprint 4 — Canje con QR (token efímero + idempotencia)
**Objetivo**: flujo seguro de canje con QR de un solo uso.

**Tareas**
- API:
  - `POST /v1/promotions/:id/redeem-intent` (Auth: user) → JWT con `jti`, `promoId`, `sub`, `exp~90s`.
  - `POST /v1/redeem/verify` (Auth: admin) → verifica, **idempotencia por `jti`**: crea `Redemption` + `PointsLedger(delta=promo.points)`.
  - Índice único `Redemption.jti`.
- Mobile:
  - User: ver QR con `token`.
  - Admin: escanear con `expo-barcode-scanner` y postear `token` a `/redeem/verify`.

**DoD**
- Mismo `token` dos veces: la segunda retorna duplicado/idempotente.
- Token expirado → 401/422.

**Pruebas**
- Escanear dos veces: un solo ledger creado.

---

### Sprint 5 — Límites (“cap”) por usuario/promo/ventana
**Objetivo**: evitar abuso.

**Tareas**
- Añadir en `Promotion` campos `perUserCap` (total), `capPerDay`, `capPerWeek`, `capPerMonth` (opcionales).
- En verificación del canje: contar canjes del usuario en la ventana (ej., día actual) y bloquear si supera el cap.
- Mensajes claros: `CAP_EXCEEDED` con detalle.

**DoD**
- `capPerDay=1` impide segundo canje el mismo día.

**Pruebas**
- Dos canjes consecutivos en el día: segundo falla; día siguiente: permite.

---

### Sprint 6 — Geobound “suave” (anti-canje remoto)
**Objetivo**: impedir canjes hechos lejos del punto autorizado.

**Tareas**
- Guardar `School.location` (lat/lon).
- Mobile (admin): pedir permiso de ubicación en pantalla “Escanear” y enviar `{ token, adminLocation }`.
- API: Haversine; parámetro `GEOBOUND_METERS` (ej. 200 m). Fuera de radio → `OUT_OF_GEOFENCE`.
- Auditoría: guardar coordenadas del canje.

**DoD**
- Escaneo a >200 m del colegio: bloqueado.

**Pruebas**
- Mock ubicaciones dentro/fuera del radio.

---

### Sprint 7 — Dashboard admin (KPIs + gestión básica)
**Objetivo**: visibilidad y edición mínima.

**Tareas**
- KPIs: canjes por día (últimos 30), top promos, puntos emitidos, conversión por colegio.
- Filtros por `schoolId` (admin con múltiples colegios).
- CRUD liviano de promos: title, points, schoolId?, fechas, caps.
- Tech: Next.js + shadcn/ui + TanStack Table + Recharts; endpoints `/admin/kpis`, `/admin/promotions` (RBAC).

**DoD**
- Ver KPIs y editar/crear promo.

**Pruebas**
- Crear promo desde admin y verla en mobile si corresponde.

---

### Sprint 8 — Observabilidad, anti-abuso extra y pulido
**Objetivo**: robustez operativa.

**Tareas**
- Rate limiting en `/redeem/verify` (Redis/Upstash).
- Audit log completo (quién, cuándo, IP/device, location).
- Sentry en las tres apps.
- Tests e2e (Playwright admin, Detox opcional RN).
- CI/CD básico: API (Fly/Render/Railway), Admin (Vercel), Mobile (EAS).

**DoD**
- Logs y errores visibles; límites activos; build pipelines funcionando.

---

## Definiciones clave (cap & geobound)

### ¿Qué es “cap por usuario/promo/ventana”?
Reglas que limitan cuántas veces un **mismo usuario** puede canjear una **misma promo** en una **ventana temporal**:
- `perUserCap`: máximo total (ej. 5 canjes por usuario para esa promo, sin importar el tiempo).
- `capPerDay`: máximo por día (ej. 1/día).
- `capPerWeek` o `capPerMonth`: análogos por semana/mes.

**Ejemplo**: `capPerDay=1` y `perUserCap=10` → a lo sumo 1 canje por día, y nunca más de 10 en total.

### ¿Qué es “geobound suave”?
Un radio de distancia (ej. **200 m**) alrededor del **colegio** (o punto autorizado). El canje solo es válido si el **admin** que escanea está **dentro** de ese radio.  
Objetivo: evitar que un token QR se use a km de distancia. (No bloquea todos los fraudes, pero baja mucho el abuso trivial.)

---

## Correr la app móvil en Mac (simuladores)

### Requisitos comunes
- macOS actualizado
- Node 20+, pnpm 9+
- **Expo CLI** (se usa vía `npx expo` automáticamente)
- Proyecto levantado (`pnpm install` en la raíz)

### iOS Simulator (Xcode)
1. Instala **Xcode** desde App Store.
2. Abre Xcode → Preferences → **Locations** → instala **Command Line Tools**.
3. Abre el simulador: `open -a Simulator` (o desde Xcode).
4. En el proyecto:
   ```bash
   cd esquina-devoto/apps/mobile
   pnpm start --clear
   ```
   En el menú de Expo, presioná **i** para abrir en iOS Simulator.

> Acceso a API: el simulador iOS suele resolver `localhost`. Si falla, usa `http://127.0.0.1:43001/v1` o tu IP LAN.

### Android Emulator (Android Studio)
1. Instala **Android Studio**.
2. **SDK Manager**: instala SDK Platform (mínimo API 34) + **Android SDK Platform-Tools**.
3. **AVD Manager**: crea un dispositivo (Pixel series) con imagen recomendada (x86_64/arm64-v8a).
4. Iniciá el emulador.
5. En el proyecto:
   ```bash
   cd esquina-devoto/apps/mobile
   pnpm start --clear
   ```
   En el menú de Expo, presioná **a** para abrir en Android.

> Acceso a API en Android emulador: **`http://10.0.2.2:43001/v1`** (no `localhost`).

### Dispositivo físico (opcional)
- Conéctalo a la misma red Wi‑Fi que tu Mac.
- En Expo, modo **LAN**; escaneá el QR con la app Expo Go.
- En `.env`: usar **IP LAN** de tu Mac (ej. `http://192.168.0.23:43001/v1`).

---

## Pruebas rápidas (curl & flujos)

### Sanidad API
```bash
curl http://localhost:43001/v1/health
curl http://localhost:43001/v1/promotions
```

### Auth Supabase (conceptual)
- RN maneja el login. Para probar server-side, envía un `Authorization: Bearer <jwt>` real desde el cliente.
- En rutas protegidas sin token → 401 esperado.

### Redeem flow (demo)
1. Usuario pide `POST /v1/promotions/:id/redeem-intent` → `{ token, expiresAt }`.
2. Admin escanea y envía `POST /v1/redeem/verify { token, adminLocation? }`.
3. Primer intento → `ok: true`; segundo → duplicado/idempotente.

---

## Troubleshooting

- **pnpm instala en la raíz por error**: ejecutá desde el paquete correcto o usa `pnpm -C apps/mobile ...`.  
- **Expo no llega a la API**: en Android usa `10.0.2.2`; en dispositivo físico, IP LAN de tu Mac; revisá CORS en Nest (habilitado).  
- **Prisma P1012 (relación)**: agrega back-relations (p. ej. `User.adminMemberships AdminMembership[]`).  
- **QR expirado**: TTL es corto (90s). Generá nuevamente.  
- **Cap no funciona**: revisá comparaciones por fecha (timezone/UTC); usa `created_at >= NOW() - interval '1 day'`.  
- **Geobound**: valida que envíes location desde admin y que el cálculo Haversine use metros.

---

## Hecho para Cursor
- Puedes dividir este MD en tasks y pegarlas directo en Cursor.  
- Todos los comandos asumen estructura monorepo con `apps/*` y `packages/*`.

¡Éxitos con el build!
