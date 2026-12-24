const secret = process.env.APP_SECRET;

if (!secret) {
  throw new Error('APP_SECRET environment variable is not set.');
}

export default {
  jwt: {
    secret,
    expiresIn: '1d' as const,
  },
};
