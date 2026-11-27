/** Point every test at the test database (never the dev one). */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://pgos:pgos@localhost:5432/pgos_test';
