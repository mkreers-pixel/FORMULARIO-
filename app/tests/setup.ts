process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:5433/lucidtouch_test'
process.env.AUTH_SECRET = 'test-secret-test-secret-test-secret-123'
process.env.APP_URL = 'http://app.test'
process.env.RESEND_API_KEY = ''
