import * as fs from 'fs';
import * as path from 'path';
import { conEnv } from '../../test/entorno';
import { esTienda, sembrarAgentes } from '../../prisma/seed-agentes';

/** Base en memoria con lo mínimo que usa sembrarAgentes (sólo upsert). */
function baseFalsa() {
  let id = 0;
  const tabla = (coincide: (fila: any, where: any) => boolean) => {
    const filas: any[] = [];
    return {
      filas,
      upsert: jest.fn(async ({ where, update, create }) => {
        const previa = filas.find((f) => coincide(f, where));
        if (previa) return Object.assign(previa, update);
        const fila = { id: ++id, ...create };
        filas.push(fila);
        return fila;
      }),
    };
  };
  return {
    usuario: tabla((f, w) => f.username === w.username),
    agenteDepartamento: tabla((f, w) => f.clave === w.clave),
    agenteConexion: tabla((f, w) => f.origen === w.origen_destino.origen && f.destino === w.origen_destino.destino),
  };
}

describe('semilla de los agentes por departamento (ADR-017)', () => {
  it('crea los 5 departamentos en pausa, con Ventas y Dirección sin agente', async () => {
    const db = baseFalsa();
    await sembrarAgentes(db as any);
    const nodos = db.agenteDepartamento.filas;
    expect(nodos.map((n) => [n.clave, n.nombre, n.tieneAgente, n.activo])).toEqual([
      ['VENTAS', 'Ventas', false, false],
      ['ALMACEN', 'Almacén', true, false],
      ['COMPRAS', 'Compras', true, false],
      ['FINANZAS', 'Finanzas', true, false],
      ['DIRECCION', 'Dirección', false, false],
    ]);
    const parametros = Object.fromEntries(nodos.map((n) => [n.clave, n.parametros]));
    expect(parametros).toEqual({
      VENTAS: {},
      ALMACEN: { diasEspera: 7, maximoProductos: 50 },
      COMPRAS: {},
      FINANZAS: { reservaMinima: 0, diasVencimiento: 30 },
      DIRECCION: {},
    });
  });

  it('conecta sólo Almacén → Compras → Finanzas → Dirección', async () => {
    const db = baseFalsa();
    await sembrarAgentes(db as any);
    expect(db.agenteConexion.filas.map((c) => `${c.origen}>${c.destino}`)).toEqual([
      'ALMACEN>COMPRAS', 'COMPRAS>FINANZAS', 'FINANZAS>DIRECCION',
    ]);
  });

  it('crea un usuario de sistema sin acceso ni roles por agente y lo liga a su nodo', async () => {
    const db = baseFalsa();
    await sembrarAgentes(db as any);
    const usuarios = db.usuario.filas;
    expect(usuarios.map((u) => u.username)).toEqual(['agente-almacen', 'agente-compras', 'agente-finanzas']);
    for (const u of usuarios) {
      expect(u).toMatchObject({ email: `${u.username}@sistema.local`, passwordHash: '!', estatus: 'INACTIVO', esSistema: true });
      expect(u.roles).toBeUndefined();
    }
    const ligas = Object.fromEntries(db.agenteDepartamento.filas.map((n) => [n.clave, n.usuarioId]));
    expect(ligas).toEqual({
      VENTAS: null, ALMACEN: usuarios[0].id, COMPRAS: usuarios[1].id, FINANZAS: usuarios[2].id, DIRECCION: null,
    });
  });

  it('volver a sembrar no duplica ni cambia lo que la persona ajustó', async () => {
    const db = baseFalsa();
    await sembrarAgentes(db as any);
    const almacen = db.agenteDepartamento.filas.find((n) => n.clave === 'ALMACEN');
    Object.assign(almacen, { activo: true, parametros: { diasEspera: 3 }, usuarioId: null });
    db.agenteConexion.filas[0].activa = false;
    await sembrarAgentes(db as any);
    expect(almacen).toMatchObject({ activo: true, parametros: { diasEspera: 3 }, usuarioId: db.usuario.filas[0].id });
    expect(db.agenteConexion.filas[0].activa).toBe(false);
    expect(db.usuario.filas).toHaveLength(3);
    expect(db.agenteDepartamento.filas).toHaveLength(5);
    expect(db.agenteConexion.filas).toHaveLength(3);
    for (const [{ update }] of db.agenteDepartamento.upsert.mock.calls) {
      expect(update).not.toHaveProperty('activo');
      expect(update).not.toHaveProperty('parametros');
    }
  });

  it.each(['TIENDA', ' tienda '])('en el servidor de una tienda (ERP_MODO=«%s») se niega y no escribe nada', (modo) =>
    conEnv({ ERP_MODO: modo }, async () => {
      const db = baseFalsa();
      expect(esTienda()).toBe(true);
      await expect(sembrarAgentes(db as any)).rejects.toThrow(/ERP_MODO=TIENDA.*principal/s);
      expect(db.usuario.upsert).not.toHaveBeenCalled();
      expect(db.agenteDepartamento.upsert).not.toHaveBeenCalled();
    }));

  it.each([undefined, '', 'NUBE', 'TIENDAS'])('con ERP_MODO=%s siembra', (modo) =>
    conEnv({ ERP_MODO: modo }, async () => {
      const db = baseFalsa();
      await sembrarAgentes(db as any);
      expect(db.agenteDepartamento.filas).toHaveLength(5);
    }));

  it('no importa nada de src/: la imagen de producción sólo lleva dist/ y prisma/', () => {
    const codigo = fs.readFileSync(path.join(__dirname, '..', '..', 'prisma', 'seed-agentes.ts'), 'utf-8');
    expect(codigo).not.toMatch(/(from|import|require\()\s*\(?\s*['"][^'"]*\bsrc\//);
  });
});
