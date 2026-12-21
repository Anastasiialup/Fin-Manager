import type { Config } from 'jest';
import nextJest from 'next/jest.js';

/*
 * Тести всього монорепозиторію — окремий проєкт Jest для кожної частини:
 *  - web: шлюз Next.js (трансформація next/jest);
 *  - shared, core, integrations: TypeScript через SWC з декораторами NestJS.
 * Запуск: npm test (усе) або npx jest --selectProjects core.
 */

const swc = ['@swc/jest', {
  jsc: {
    parser: { syntax: 'typescript', decorators: true },
    transform: { legacyDecorator: true, decoratorMetadata: true },
    target: 'es2022',
  },
  module: { type: 'commonjs' },
}];

const aliases = {
  '^@fin/shared/(.*)$': '<rootDir>/packages/shared/src/$1',
  '^@fin/service-kit/(.*)$': '<rootDir>/packages/service-kit/src/$1',
};

const serviceProject = (name: string, dir: string): Config => ({
  displayName: name,
  rootDir: '.',
  testEnvironment: 'node',
  testMatch: [`<rootDir>/${dir}/test/**/*.test.ts`],
  transform: { '^.+\\.ts$': swc as never },
  moduleNameMapper: aliases,
});

const createWebConfig = nextJest({ dir: './' });

export default async (): Promise<Config> => {
  const web = await createWebConfig({
    displayName: 'web',
    testEnvironment: 'node',
    testMatch: ['<rootDir>/test/**/*.test.ts?(x)'],
    moduleNameMapper: {
      ...aliases,
      '^server-only$': '<rootDir>/test/stubs/server-only.ts',
      '^(lib|components|features)/(.*)$': '<rootDir>/src/$1/$2',
    },
  })();

  return {
    coverageProvider: 'v8',
    testTimeout: 30000,
    collectCoverageFrom: [
      'packages/*/src/**/*.ts',
      'services/*/src/**/*.ts',
      'services/core/database/migrator.ts',
      'src/lib/services.ts',
      'src/app/api/\\[...path\\]/route.ts',
      '!services/*/src/main.ts',
      '!packages/service-kit/src/env.ts',
    ],
    coverageThreshold: {
      global: { statements: 80, branches: 70, functions: 80, lines: 80 },
    },
    projects: [
      web as never, // next/jest повертає тип зі своєї копії @jest/types
      serviceProject('shared', 'packages/shared'),
      serviceProject('core', 'services/core'),
      serviceProject('integrations', 'services/integrations'),
    ],
  };
};
