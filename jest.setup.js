// Os testes usam fakes e não leem o .env: basta um segredo qualquer para o JWT.
process.env.APP_SECRET = 'jest-test-secret';
