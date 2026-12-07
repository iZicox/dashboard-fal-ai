# fal Studio · Dashboard de IA generativa de imágenes

Aplicación web local para generar imágenes con los modelos de **fal.ai**:

| Familia | Modelos | Texto → Imagen | Imagen → Imagen |
|---|---|---|---|
| **GPT Image** (OpenAI) | GPT Image 2.6 Flare y Sunburst, GPT Image 2, GPT Image 1.5 | ✔ | ✔ (hasta 16 referencias) |
| **Nano Banana** (Google) | Nano Banana 2.1, Pro, 2 y original | ✔ | ✔ (hasta 14 referencias) |
| **Z-Image** (Tongyi-MAI) | Z-Image Turbo | ✔ | ✔ (1 referencia) |

Incluye **historial** de todas las ejecuciones (prompt, parámetros, referencias, resultados y la petición y respuesta de fal), **plantillas reutilizables** (prompt base con `{{variables}}` + imágenes de referencia fijas o reemplazables), **control de gastos** (coste estimado antes de generar, coste real cuando fal lo factura y resumen de todo lo gastado) y persistencia completa en **MySQL dentro de Docker** (también las imágenes).

Todos los modelos salvo GPT Image 1.5 permiten salida **4:5 de 1080×1350 px** (se genera en 4:5 y se ajusta a esa medida al guardar).

**Stack:** Node 24 · Express 5 + TypeScript (backend) · React 19 + Vite + TanStack Query (frontend) · MySQL 8.4 (Docker).

---

## Puesta en marcha

Requisitos: Node 20+ (probado con 24), Docker Desktop.

```bash
# 1. Variables de entorno (ya existe un .env con contraseñas generadas; solo falta la clave)
#    Edita .env en la raíz y pon tu clave: FAL_KEY=...   (https://fal.ai/dashboard/keys)

# 2. Dependencias
npm install

# 3. Base de datos en Docker (volumen persistente "fal_dashboard_mysql_data")
npm run db:up

# 4. Backend + frontend en modo desarrollo
npm run dev
```

- Frontend: http://localhost:5173
- API: http://127.0.0.1:4000/api (salud: `/api/health`)
- Las migraciones se aplican solas al arrancar el backend (`DB_AUTO_MIGRATE=true`) e incluyen la plantilla de ejemplo **«Producto e-commerce con reseñas»** y 8 plantillas de **anuncios para redes sociales** (ver [Plantillas incluidas](#plantillas-incluidas)).

### Otros comandos

| Comando | Qué hace |
|---|---|
| `npm run db:up` / `db:down` | Levanta / para MySQL (los datos se conservan en el volumen) |
| `npm run db:logs` | Logs de MySQL |
| `npm run db:adminer` | Adminer en http://localhost:8081 para inspeccionar la BD (servidor `mysql`) |
| `npm run db:migrate` | Aplica migraciones manualmente |
| `npm run typecheck` | Comprueba tipos de backend y frontend |
| `npm test` | Tests del backend (motor de plantillas y validación de parámetros) |
| `npm run build` y luego `npm start` | Compila todo; el backend sirve también el frontend en http://127.0.0.1:4000 |

---

## Configuración (`.env`)

Hay **un único `.env` en la raíz** para todo el sistema:

- **Backend:** `backend/src/config/env.ts` sube un directorio desde `backend/` (`../.env`), valida todas las variables con zod y expone un objeto `config` tipado. Ningún otro fichero lee `process.env`. Con `ENV_FILE=/ruta/.env` se puede usar otro fichero.
- **Docker Compose** lee el mismo `.env` para crear la base de datos.
- **Vite** lo lee para conocer los puertos. `FAL_KEY` **nunca** llega al navegador: solo la usa el backend.

Variables principales (ver `.env.example`): `FAL_KEY`, `FAL_BILLING_KEY` (opcional, ver [Costes](#costes)), `BACKEND_PORT`, `FRONTEND_PORT`, `DB_*`, `STORAGE_DRIVER` (`database` = imágenes en MySQL como LONGBLOB · `local` = en disco), `MAX_UPLOAD_MB`, `FAL_UPLOAD_CACHE_HOURS`.

---

## Arquitectura

```
dashboard-fal-ai/
├── .env / .env.example        Configuración de todo el sistema
├── docker-compose.yml         MySQL 8.4 (+ Adminer opcional)
├── backend/src/
│   ├── config/env.ts          Lee ../.env, valida y exporta `config`
│   ├── container.ts           Raíz de composición: crea e inyecta dependencias
│   ├── app.ts / server.ts     Express (rutas por módulo) y arranque
│   ├── core/                  Errores, validación, logger, paginación, middlewares HTTP
│   ├── db/                    Pool MySQL, helpers, migraciones versionadas (TypeScript)
│   ├── providers/fal/         Adaptador del SDK de fal (único punto que conoce @fal-ai/client) y cliente de facturación
│   └── modules/
│       ├── models/            Catálogo declarativo de modelos + validación de parámetros
│       │   └── definitions/   gpt-image.ts · nano-banana.ts · z-image.ts
│       ├── assets/            Imágenes: almacenamiento intercambiable (MySQL/disco), miniaturas, caché de subida a fal
│       ├── generations/       Ejecuciones e historial (proceso en segundo plano + reanudación)
│       ├── templates/         Plantillas: CRUD, motor {{variables}}, ejecución
│       ├── costs/             Registro de gastos, resúmenes y sincronización con la facturación de fal
│       ├── stats/ · health/   Panel de inicio y estado del sistema
└── frontend/src/
    ├── api/                   Tipos, cliente HTTP, endpoints y hooks (TanStack Query)
    ├── components/            UI reutilizable (selector de modelo, formulario dinámico de parámetros, imágenes…)
    ├── lib/                   Formato, parámetros y motor de prompts (igual que el backend)
    └── pages/                 Inicio · Estudio · Historial · Detalle · Plantillas · Editor · Usar plantilla · Gastos
```

Cada módulo del backend sigue la misma forma: **routes** (HTTP + validación zod) → **service** (casos de uso) → **repository** (SQL). Los servicios reciben sus dependencias por constructor en `container.ts`, así se pueden sustituir (otro proveedor, otro almacenamiento, mocks en tests).

### Flujo de una generación

1. `POST /api/generations` valida modelo, modo, parámetros e imágenes contra el catálogo y guarda la ejecución como `queued` → responde **202** al momento.
2. En segundo plano: sube las referencias al CDN de fal (con caché), llama al endpoint con `fal.subscribe`, guarda el `request_id` en cuanto fal lo asigna, **descarga las imágenes generadas** y las guarda en MySQL (no dependemos de que fal las conserve), y marca `completed` o `failed` con un mensaje claro.
3. El frontend consulta el estado cada 1,5 s hasta que termina, con la posición en la cola de fal mientras espera.
4. Si el backend se reinicia a mitad, al arrancar **retoma** las peticiones que ya tenían `request_id`.

**Cancelar.** Mientras la generación no ha empezado a generarse, el botón *Cancelar* la detiene sin coste: si aún no se ha enviado, no se envía; si espera en la cola de fal, fal la retira y no la procesa. Cuando fal ya la está generando no se ofrece, porque fal la terminaría y cobraría igual. Queda con el estado **Cancelada** y cuenta 0 en los gastos.

### Modelo de datos (MySQL)

- `assets`: metadatos de cada imagen (subida o generada), deduplicadas por SHA-256. `storage_objects`: los binarios (driver `database`).
- `generations` + `generation_assets` (entradas y salidas ordenadas).
- `templates` + `template_images` (imagen por defecto opcional, `replaceable`, `required`).
- `generation_costs`: registro de gastos, una fila por petición a fal (coste estimado, coste real y desglose). No tiene clave foránea a `generations`: si borras una generación, su gasto sigue contando.
- `schema_migrations`: control de versiones del esquema.

Al borrar una generación o plantilla, las imágenes que dejan de usarse se eliminan; las que siguen en uso se conservan.

### Plantillas

- El prompt base admite huecos `{{producto}}`, `{{resena_1}}`… Las variables se detectan solas; a cada una se le puede dar etiqueta, valor por defecto, ejemplo y si es obligatoria.
- Imágenes: **fijas** (se envían siempre: un fondo, un logo, un estilo), **reemplazables** (se pueden cambiar en cada uso) o **huecos** sin imagen por defecto (se suben al usarla, p. ej. la foto del producto).
- Al usarla se puede cargar la última ejecución, cambiar solo lo necesario, añadir referencias puntuales o probar con otro modelo.
- Cualquier generación del historial (o el borrador del Estudio) se puede **guardar como plantilla**.

### Plantillas incluidas

Categoría **Anuncios redes sociales** (todas parten de la foto real del producto y piden al modelo que la respete tal cual):

| Plantilla | Formato | Modelo |
|---|---|---|
| Anuncio lifestyle: producto en escena | 4:5 feed | Nano Banana 2.1 |
| Anuncio de oferta con texto (titular, texto secundario, botón y logotipo opcional) | 1:1 | GPT Image 2 |
| Anuncio para Stories y Reels (respeta las zonas que tapa la interfaz) | 9:16 | Nano Banana 2.1 |
| Estilo UGC: cliente con el producto | 4:5 | Nano Banana 2.1 |
| Beneficios del producto con iconos | 4:5 | Nano Banana 2.1 |
| Bodegón de producto para catálogo | 1:1 | Nano Banana 2.1 |
| Campaña de temporada (Black Friday, Navidad…) | 4:5 | Nano Banana 2.1 |
| Problema y solución: antes y después | 1:1 | Nano Banana 2.1 |

Están definidas en `backend/src/db/migrations/data/social-ad-templates.ts` y un test comprueba que sus parámetros y variables son válidos.

---

## Costes

El dashboard calcula lo que cuesta cada imagen en tres momentos:

1. **Antes de generar.** En el Estudio y al usar una plantilla, encima del botón *Generar* aparece el **coste estimado** según el modelo, el modo, el número de imágenes, la resolución o el tamaño, la calidad y las referencias. Se puede desplegar para ver el desglose. Las tarifas son las que fal publica en la página de cada modelo; están en las definiciones (`backend/src/modules/models/definitions/`, campo `pricing`) y la fecha en que se copiaron, en `PRICES_CHECKED_AT` (`models/pricing.ts`).
2. **Al terminar.** El estimado se recalcula con las imágenes que el modelo ha devuelto de verdad (cuántas y de qué tamaño).
3. **Cuando fal lo factura.** El backend consulta la API de facturación de fal (`GET https://api.fal.ai/v1/models/billing-events?request_id=…`) y guarda el **coste real**, que sustituye al estimado. fal tarda unos minutos en registrar cada cargo, así que se reintenta al terminar la generación y después cada 10 minutos (o al pulsar *Sincronizar con fal* en la página de Gastos).

La página **Gastos** muestra el total del periodo (7 días, 30 días, este mes, 90 días o todo), el gasto de hoy, del mes y desde el principio, el coste medio por imagen, un gráfico por día o por mes, el gasto por modelo y la lista de peticiones con su coste estimado y real.

**Coste real y permisos de la clave.** Leer la facturación exige una clave de fal con el permiso **BILLING** (o **FULL**, o una clave ADMIN antigua). Una clave creada con el preset **API** puede generar imágenes, pero no leer la facturación. En ese caso la app sigue funcionando y muestra los costes como estimados. Para ver los reales, crea una segunda clave con el preset BILLING en fal.ai → Dashboard → Keys y ponla en `FAL_BILLING_KEY` (si se deja vacía se usa `FAL_KEY`).

Notas:

- Los importes van en dólares, como factura fal. «≈» marca un coste estimado.
- GPT Image 2 y Nano Banana 2.1 se facturan por tokens: su estimado sale de la tabla orientativa que publica fal y puede diferir algo del real.
- Una generación fallida que no llegó a fal no cuesta nada. Si fal sí la procesó y la cobró, aparece el cargo real.
- fal solo deja consultar la facturación de los últimos 90 días; lo más antiguo se queda con el estimado.

---

## Cómo ampliar

**Añadir un modelo de imagen** (sin tocar el frontend):

1. Consulta su esquema en la documentación de fal (MCP `fal-docs` del proyecto o `https://fal.ai/models/<endpoint>/api`).
2. Añade su definición en `backend/src/modules/models/definitions/` (endpoint por modo, parámetros con las fábricas de `params.ts` y `imageInput` con el campo `image_urls` o `image_url`). Si el payload es especial, define `buildInput`. Para que tenga coste estimado, añade `pricing` (`perImagePricing`, `perMegapixelPricing` o una regla propia, ver `models/pricing.ts`) con la tarifa de la página del modelo en fal.
3. Si es una familia nueva, regístrala en `defaultFamilies` (`model.registry.ts`).

El Estudio, el editor de plantillas y la validación del backend se adaptan solos.

**Añadir una función nueva** (p. ej. vídeo, upscaling, eliminar fondos):

- Backend: crea `backend/src/modules/<modulo>/` con routes/service/repository, instancia el servicio en `container.ts`, monta el router en `app.ts` y, si necesita tablas, añade una migración en `db/migrations/` (y regístrala en `index.ts`).
- Frontend: añade endpoints y hooks en `src/api/`, la página en `src/pages/`, la ruta en `App.tsx` y el enlace en `components/layout/AppLayout.tsx`.

**Cambiar de almacenamiento:** `STORAGE_DRIVER=local` guarda los ficheros en disco. Las imágenes antiguas se siguen leyendo con el driver con el que se guardaron. Para S3 u otro, implementa `BlobStorage` (`modules/assets/storage/`).

---

## API (resumen)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/health` | Estado de API, MySQL y FAL_KEY |
| GET | `/api/models` | Catálogo de familias, modelos, modos y parámetros |
| POST | `/api/assets` | Subir imágenes (multipart, campo `files`) |
| GET | `/api/assets` · `/:id` · `/:id/content` · `/:id/thumbnail` | Biblioteca de imágenes |
| POST | `/api/generations` | Lanzar generación `{ modelId, mode, prompt, params, inputAssetIds }` |
| POST | `/api/generations/estimate` | Coste estimado de esa misma generación, sin lanzarla |
| GET | `/api/generations` | Historial con filtros (`modelId`, `mode`, `status`, `search`, `favorite`, `templateId`) y paginación |
| GET · PATCH · DELETE | `/api/generations/:id` | Detalle · favorito · borrar |
| POST | `/api/generations/:id/rerun` | Repetir |
| POST | `/api/generations/:id/cancel` | Cancelar mientras espera en la cola (sin coste) |
| GET · POST | `/api/templates` | Listar · crear |
| GET · PUT · DELETE | `/api/templates/:id` | Detalle · editar · borrar |
| POST | `/api/templates/:id/run` | Ejecutar `{ variables, images, extraAssetIds?, modelId?, params? }` |
| POST | `/api/templates/:id/estimate` | Coste estimado de ejecutarla (mismo cuerpo que `/run`) |
| POST | `/api/templates/:id/preview` · `/duplicate` | Prompt final · duplicar |
| PUT | `/api/templates/:id/cover` | Portada |
| GET | `/api/stats` | Métricas del panel de inicio |
| GET | `/api/costs/summary?period=30d` | Resumen de gastos (`7d`, `30d`, `month`, `90d`, `all`) |
| GET | `/api/costs/records` | Peticiones con su coste (`period`, `modelId`, `sort=recent\|cost`, paginación) |
| POST | `/api/costs/sync` | Consultar ya a fal el coste real pendiente |
| GET | `/api/costs/billing` | Estado del acceso a la facturación de fal |
