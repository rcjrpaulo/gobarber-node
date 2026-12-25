import BCryptHashProvider from './BCryptHashProvider';

describe('BCryptHashProvider', () => {
  it('should generate a hash that is not the plain text', async () => {
    const hashProvider = new BCryptHashProvider();

    const hashed = await hashProvider.generateHash('123456');

    expect(hashed).not.toBe('123456');
    expect(hashed).not.toContain('123456');
  });

  it('should generate a different hash each time for the same text', async () => {
    const hashProvider = new BCryptHashProvider();

    const first = await hashProvider.generateHash('123456');
    const second = await hashProvider.generateHash('123456');

    expect(first).not.toBe(second);
  });

  it('should match only the text that created the hash', async () => {
    const hashProvider = new BCryptHashProvider();

    const hashed = await hashProvider.generateHash('123456');

    await expect(hashProvider.compareHash('123456', hashed)).resolves.toBe(
      true,
    );
    await expect(hashProvider.compareHash('654321', hashed)).resolves.toBe(
      false,
    );
  });
});
