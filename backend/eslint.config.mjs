// ESLint 10 (configuración plana). `npm run lint` sólo revisa y es el que corre
// el CI; `npm run lint:fix` aplica las correcciones automáticas.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: { globals: { ...globals.node, ...globals.jest } },
    rules: {
      // El proyecto usa `any` a propósito en más de 500 lugares (filas de
      // Prisma con include, dobles de prueba). Prohibirlo es otro trabajo.
      '@typescript-eslint/no-explicit-any': 'off',
      // Parámetros sin usar: se aceptan, varios servicios reciben el usuario
      // que opera por firma. `const { x, ...resto }` es para quitar `x`.
      '@typescript-eslint/no-unused-vars': ['error', { args: 'none', ignoreRestSiblings: true }],
    },
  },
  {
    // Las pruebas recargan módulos con require() después de jest.resetModules().
    files: ['**/*.spec.ts'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
