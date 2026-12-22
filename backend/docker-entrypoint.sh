#!/bin/sh
# Aplica el schema de Prisma contra la BD antes de arrancar el servidor.
# El proyecto usa `prisma db push` (no `prisma migrate`, no hay carpeta
# prisma/migrations — ver docs/vault/Decisiones), así que esto es lo mismo
# que se corre a mano en desarrollo, solo que automático en el contenedor.
#
# Sin esto, un `docker compose up` contra una BD nueva (volumen vacío) hace
# que el backend truene al arrancar: los módulos que leen tablas en su
# onModuleInit (p.ej. WorkflowModule) lanzan P2021 "table does not exist" y
# el proceso de Node termina con código 1 — encontrado corriendo
# docker-compose de verdad, ver docs/vault/Roadmap.md.
set -e

echo "[entrypoint] Aplicando schema de Prisma (db push)..."
npx prisma db push --skip-generate --accept-data-loss

if [ "$SEED_ON_START" = "true" ]; then
  echo "[entrypoint] SEED_ON_START=true — corriendo seed..."
  npx prisma db seed || echo "[entrypoint] Seed falló o ya había datos, continuando de todas formas"
fi

echo "[entrypoint] Arrancando backend..."
exec node dist/src/main.js
