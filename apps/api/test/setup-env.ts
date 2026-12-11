import { TEST_DATABASE_URL } from './env';

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';
process.env.CRON_SECRET = 'test-cron-secret-123456';
process.env.PLATFORM_ADMIN_PHONES = '9000099999';
