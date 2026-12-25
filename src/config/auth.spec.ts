describe('auth config', () => {
  const originalSecret = process.env.APP_SECRET;

  afterEach(() => {
    process.env.APP_SECRET = originalSecret;
  });

  it('should read the JWT secret from the APP_SECRET environment variable', async () => {
    process.env.APP_SECRET = 'secret-from-environment';

    await jest.isolateModulesAsync(async () => {
      const { default: authConfig } = await import('./auth');

      expect(authConfig.jwt.secret).toBe('secret-from-environment');
      expect(authConfig.jwt.expiresIn).toBe('1d');
    });
  });

  it('should refuse to load without the secret', async () => {
    delete process.env.APP_SECRET;

    await jest.isolateModulesAsync(async () => {
      await expect(import('./auth')).rejects.toThrow(
        'APP_SECRET environment variable is not set.',
      );
    });
  });
});
