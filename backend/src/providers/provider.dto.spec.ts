import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProviderDto, UpdateProviderDto } from './dto/provider.dto';

// Con el formulario de alta y edición de proveedores: el servidor rechaza campos que no
// conoce (forbidNonWhitelisted) y la base guarda el código en 20 caracteres y el RFC en 13.
const opciones = { whitelist: true, forbidNonWhitelisted: true };
const base = { codigo: 'PROV-1', rfc: 'ABC010101AB1', razonSocial: 'Abarrotes del Norte' };

async function errores(clase: any, datos: object) {
  return (await validate(plainToInstance(clase, datos), opciones)).map((e) => e.property);
}

describe('CreateProviderDto', () => {
  it('acepta un proveedor con RFC de persona moral (12) o física (13)', async () => {
    expect(await errores(CreateProviderDto, base)).toEqual([]);
    expect(await errores(CreateProviderDto, { ...base, rfc: 'ABCD010101AB1' })).toEqual([]);
  });

  it('el RFC se guarda sin espacios y en mayúsculas', () => {
    expect(plainToInstance(CreateProviderDto, { ...base, rfc: ' abc010101ab1 ' }).rfc).toBe('ABC010101AB1');
  });

  it.each(['ABC0101', 'ABC010101AB12X', '123010101AB1', 'ABC-010101-AB1'])('no acepta el RFC «%s»', async (rfc) => {
    expect(await errores(CreateProviderDto, { ...base, rfc })).toEqual(['rfc']);
  });

  it('no acepta un código de más de 20 caracteres', async () => {
    expect(await errores(CreateProviderDto, { ...base, codigo: 'X'.repeat(21) })).toEqual(['codigo']);
  });
});

describe('UpdateProviderDto', () => {
  it('deja cambiar ciudad y estado, igual que en el alta', async () => {
    expect(await errores(UpdateProviderDto, { ciudad: 'Chihuahua', estado: 'Chihuahua' })).toEqual([]);
  });

  it('el estatus sólo puede ser ACTIVO, INACTIVO o SUSPENDIDO', async () => {
    expect(await errores(UpdateProviderDto, { estatus: 'INACTIVO' })).toEqual([]);
    expect(await errores(UpdateProviderDto, { estatus: 'BORRADO' })).toEqual(['estatus']);
  });

  it('el código y el RFC no se cambian al editar', async () => {
    expect(await errores(UpdateProviderDto, { codigo: 'OTRO' })).toEqual(['codigo']);
    expect(await errores(UpdateProviderDto, { rfc: 'XAXX010101000' })).toEqual(['rfc']);
  });
});
