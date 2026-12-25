const { pathsToModuleNameMapper } = require('ts-jest');
const { compilerOptions } = require('./tsconfig.json');

// Os testes não leem o .env: basta um segredo qualquer para assinar o JWT.
process.env.APP_SECRET = 'jest-test-secret';

// Fuso diferente de UTC de propósito, para pegar erros de data e hora.
process.env.TZ = 'America/Sao_Paulo';

module.exports = {
  clearMocks: true,
  collectCoverage: true,
  collectCoverageFrom: [
    '<rootDir>/src/**/*.ts',
    '!<rootDir>/src/**/*.spec.ts',
    '!<rootDir>/src/**/*.d.ts',
    // Só chama o listen do servidor.
    '!<rootDir>/src/shared/infra/http/server.ts',
    // Histórico do banco, não é regra do projeto.
    '!<rootDir>/src/shared/infra/typeorm/migrations/*.ts',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'text-summary', 'lcov'],
  coverageThreshold: {
    global: {
      statements: 99,
      branches: 99,
      functions: 99,
      lines: 99,
    },
  },
  moduleNameMapper: pathsToModuleNameMapper(compilerOptions.paths, {
    prefix: '<rootDir>/',
  }),
  preset: 'ts-jest',
  testEnvironment: 'node',
  testTimeout: 30000,
  testMatch: ['**/*.spec.ts'],
};
