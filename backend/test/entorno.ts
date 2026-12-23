/** Corre `fn` con esas variables de entorno (undefined = sin definir) y luego las deja como estaban. */
export const conEnv = async (vars: Record<string, string | undefined>, fn: () => unknown) => {
  const antes = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.entries(vars).forEach(([k, v]) => (v === undefined ? delete process.env[k] : (process.env[k] = v)));
  try {
    return await fn();
  } finally {
    Object.entries(antes).forEach(([k, v]) => (v === undefined ? delete process.env[k] : (process.env[k] = v)));
  }
};
