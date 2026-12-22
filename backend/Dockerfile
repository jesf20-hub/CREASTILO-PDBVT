# Dockerfile - ERP Abarrotes Backend
#
# Multi-stage: antes este Dockerfile hacía `COPY dist/` sin compilar nada —
# solo funcionaba si alguien corría `npm run build` en el host ANTES de
# `docker build` (que es lo que hace ci.yml, por eso "funcionaba" ahí). Un
# `docker build` en un clon fresco fallaba en silencio porque dist/ está en
# .gitignore y no existe hasta que se compila. Ahora el build stage compila
# desde el código fuente — `docker build` es autosuficiente.
#
# Verificado con `docker build` + `docker compose up` reales (2026-09-11).
# node:20-alpine (Alpine 3.23) trae OpenSSL 3.x, no 1.1 — Prisma necesita
# `openssl` instalado para detectar la versión correctamente, y el schema
# declara el binaryTarget `linux-musl-openssl-3.0.x` explícito (ver
# prisma/schema.prisma) porque la autodetección fallaba y generaba el
# engine equivocado (1.1.x, inexistente en la imagen).
#
# También se encontró que, contra una BD nueva (volumen vacío), el backend
# se caía por completo al arrancar: módulos como WorkflowModule leen tablas
# en su onModuleInit, y sin schema aplicado eso lanza P2021 y mata el
# proceso. docker-entrypoint.sh aplica `prisma db push` antes de arrancar —
# por eso `prisma`/`ts-node`/`typescript` se movieron a "dependencies" en
# package.json (antes eran devDependencies, no sobrevivían el
# `npm ci --only=production` de esta etapa).

FROM node:20-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate
RUN npm run build

FROM node:20-alpine
WORKDIR /app
RUN apk add --no-cache openssl
COPY package*.json ./
RUN npm ci --only=production
COPY --from=build /app/dist ./dist
COPY prisma/ ./prisma/
COPY docker-entrypoint.sh ./
RUN npx prisma generate && chmod +x docker-entrypoint.sh
EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
