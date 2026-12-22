# Guía de instalación MCP — ERP Abarrotes

> Generado 2026-08-07. Estos comandos se ejecutan **tú**, en una terminal interactiva (no yo, en esta sesión) — la app gestiona los conectores MCP vía su propia interfaz/CLI interactivo, no vía archivos de configuración que yo pueda editar a mano de forma segura.

Para cada uno: abre una terminal normal (no dentro de esta sesión de chat), y corre el comando. Si tu versión de la app usa `/mcp add` dentro del chat en vez de `claude mcp add` en la terminal del sistema, el mismo JSON de configuración aplica — usa la opción "Agregar servidor MCP" del menú `/mcp`.

---

## 1. Postgres — acceso directo a la base de datos del ERP

Te permite pedirme "consulta cuántos productos están bajo el punto de reorden" y yo corro el SQL directo contra tu BD real, sin que tengas que escribir la consulta.

```bash
claude mcp add --scope user postgres-erp \
  -- npx -y @modelcontextprotocol/server-postgres "postgresql://postgres@127.0.0.1:5432/erp_abarrotes?schema=public"
```

- Usa la misma cadena de conexión que ya está en `backend/.env` (`DATABASE_URL`) — sin contraseña porque tu Postgres local usa autenticación `trust`/peer.
- **Recomendación de seguridad**: este MCP puede ejecutar cualquier SQL, incluido `DELETE`/`DROP`. Si quieres protegerte, crea un usuario de Postgres de solo lectura y úsalo aquí en vez del superusuario:
  ```sql
  CREATE USER erp_readonly WITH PASSWORD 'algo_seguro';
  GRANT CONNECT ON DATABASE erp_abarrotes TO erp_readonly;
  GRANT USAGE ON SCHEMA public TO erp_readonly;
  GRANT SELECT ON ALL TABLES IN SCHEMA public TO erp_readonly;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO erp_readonly;
  ```
  y usa `postgresql://erp_readonly:algo_seguro@127.0.0.1:5432/erp_abarrotes` en el comando de arriba.
- Si el paquete `@modelcontextprotocol/server-postgres` ya no existe cuando lo intentes (los paquetes de referencia de MCP cambian de nombre con cierta frecuencia), busca "postgres mcp server" en el registro de servidores de tu app — el patrón del comando es el mismo, solo cambia el nombre del paquete npm.

---

## 2. GitHub — gestionar issues/PRs/CI desde el chat

```bash
claude mcp add --scope user github \
  -- npx -y @modelcontextprotocol/server-github
```

Te pedirá un **GitHub Personal Access Token** (`GITHUB_PERSONAL_ACCESS_TOKEN`):
1. Ve a https://github.com/settings/tokens → "Generate new token (classic)" o un fine-grained token
2. Permisos mínimos: `repo` (si el repo es privado) o `public_repo`, más `workflow` si quieres que gestione el CI (`.github/workflows/ci.yml`)
3. Expórtalo antes del comando: `export GITHUB_PERSONAL_ACCESS_TOKEN=ghp_...` (o en Windows: `$env:GITHUB_PERSONAL_ACCESS_TOKEN="ghp_..."`)

---

## 3. Playwright — automatizar el navegador para probar el frontend

No necesita cuenta ni API key.

```bash
claude mcp add --scope user playwright \
  -- npx @playwright/mcp@latest
```

Con esto puedo abrir el ERP en un navegador real, hacer login, navegar el POS, llenar formularios y verificar que la UI funciona — útil para probar interactivamente los módulos que marcamos como "no re-verificados" en `CONTEXTO.md`.

*(Nota: independientemente de este MCP, ya dejé configurado Playwright como dependencia de test real del proyecto — ver sección de Testing más abajo, eso corre en CI sin necesitar el MCP.)*

---

## 4. TestSprite — testing automatizado con IA

Ya tienes cuenta y me pasaste tu API key — la guardé en `backend/.env` (`TESTSPRITE_API_KEY`, archivo con `.gitignore`, nunca se sube al repo) en vez de escribirla aquí en texto plano, porque este archivo sí queda versionado en git.

Corre esto tú, en una terminal normal (sustituye `<TU_KEY>` por el valor que está en `backend/.env`):

```bash
claude mcp add --scope user testsprite \
  --env TESTSPRITE_API_KEY=<TU_KEY> \
  -- npx @testsprite/testsprite-mcp@latest
```

Si el nombre del paquete cambió desde que escribí esto, su dashboard (https://www.testsprite.com/) tiene un botón "Connect to Claude Code" que te da el comando exacto ya armado — confía en ese antes que en lo que yo escriba de memoria.

---

## 5. Graphiti — grafo de memoria/conocimiento para IA

Esta es la instalación más pesada: Graphiti necesita una base de datos de grafos corriendo (Neo4j o FalkorDB) más una API key de un LLM (OpenAI, o Anthropic si su versión lo soporta) para extraer entidades y relaciones. **Necesitas Docker instalado** (no lo detecté en este entorno).

```bash
# 1. Clona el repo oficial de Graphiti (fuera de este proyecto, en su propia carpeta)
git clone https://github.com/getzep/graphiti.git
cd graphiti/mcp_server

# 2. Configura las variables de entorno (crea un .env con tu OPENAI_API_KEY)
cp .env.example .env
# edita .env y agrega tu OPENAI_API_KEY

# 3. Levanta Neo4j + el servidor MCP con Docker Compose
docker compose up -d

# 4. Regístralo en tu app
claude mcp add --scope user graphiti \
  --transport http graphiti http://localhost:8000/mcp
```

**¿Vale la pena para este proyecto?** Graphiti sirve para que yo recuerde relaciones entre entidades a través de sesiones (ej. "el cliente X siempre pide crédito, el módulo Y depende del Z"). Para un solo proyecto ERP, mi memoria persistente en `~/.claude/projects/` más la documentación tipo Obsidian que armo abajo cubre gran parte de ese mismo propósito con muchísima menos infraestructura — te recomiendo probar primero con eso y solo montar Graphiti si de verdad sientes que hace falta el grafo de relaciones explícito.

---

## Verificar instalación

Después de agregar cualquiera de estos, corre `claude mcp list` (o `/mcp` dentro del chat) para confirmar que aparece como `✓ conectado`. Si algo falla, `claude mcp get <nombre>` muestra el error específico.
