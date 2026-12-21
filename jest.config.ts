import type { Config } from 'jest';
import nextJest from 'next/jest.js';

const createJestConfig = nextJest({ dir: './' });

const config: Config = {
  coverageProvider: 'v8',
  // за замовчуванням — Node (сервіси, API); UI-тести вмикають jsdom докблоком @jest-environment
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/**/*.test.ts?(x)'],
  collectCoverageFrom: [
    'src/server/**/*.ts',
    'src/shared/**/*.ts',
    'database/migrator.ts',
    '!src/server/container.ts',
    '!src/server/http/authed.ts',
  ],
  coverageThreshold: {
    global: { statements: 80, branches: 70, functions: 80, lines: 80 },
  },
  moduleNameMapper: {
    '^server-only$': '<rootDir>/test/stubs/server-only.ts',
    '^(server|shared|lib|components|features)/(.*)$': '<rootDir>/src/$1/$2',
  },
  testTimeout: 30000,
};

export default createJestConfig(config);
