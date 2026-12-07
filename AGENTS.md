# AGENTS.md

## Iniciar la aplicación

**Antes de iniciar la aplicación hay que iniciar Docker**, porque la base de datos MySQL corre en un contenedor. Sigue este orden desde la raíz del proyecto:

1. Comprueba que Docker está en marcha con `docker info`. Si falla, arranca Docker Desktop con `docker desktop start` (o abre la aplicación) y espera a que `docker info` responda.
2. Levanta la base de datos con `npm run db:up`.
3. Espera a que el contenedor `fal-dashboard-mysql` esté en estado `healthy` (`docker compose ps`).
4. Inicia backend y frontend con `npm run dev`.
