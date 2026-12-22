describe('winstonLoggerOptions', () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV };
    delete process.env.LOG_LEVEL;
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  it('usa nivel "debug" por defecto fuera de producción', () => {
    process.env.NODE_ENV = 'development';
    const { winstonLoggerOptions } = require('./winston.config');
    expect(winstonLoggerOptions.level).toBe('debug');
  });

  it('usa nivel "info" por defecto en producción', () => {
    process.env.NODE_ENV = 'production';
    const { winstonLoggerOptions } = require('./winston.config');
    expect(winstonLoggerOptions.level).toBe('info');
  });

  it('LOG_LEVEL explícito gana sobre el default de NODE_ENV', () => {
    process.env.NODE_ENV = 'production';
    process.env.LOG_LEVEL = 'warn';
    const { winstonLoggerOptions } = require('./winston.config');
    expect(winstonLoggerOptions.level).toBe('warn');
  });

  it('configura 3 transports: consola + rotación de app + rotación de errores', () => {
    const { winstonLoggerOptions } = require('./winston.config');
    expect(winstonLoggerOptions.transports).toHaveLength(3);
  });
});
