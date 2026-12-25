import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { compare } from 'bcryptjs';
import { sign, verify } from 'jsonwebtoken';

import authConfig from '@config/auth';
import uploadConfig from '@config/uploads';
import databaseConnection from '@shared/infra/typeorm';
import dataSource from '@shared/infra/typeorm/data-source';
import User from '@modules/users/infra/typeorm/entities/User';
import UserToken from '@modules/users/infra/typeorm/entities/UserToken';
import Appointment from '@modules/appointments/infra/typeorm/entities/Appointment';

import app from './app';

/**
 * Testes de integração da API inteira: rotas, middlewares, controllers,
 * services, repositórios do TypeORM e migrations de verdade.
 *
 * O banco é um Postgres em memória (PGlite). O driver `pg` continua sendo o
 * real, só a conexão é trocada, então não precisa de Docker nem de internet.
 * O envio de e-mail (Ethereal) é trocado por um transporte falso.
 */
jest.mock('pg', () => {
  const pg = jest.requireActual('pg');
  const { PGlite } = jest.requireActual('@electric-sql/pglite');
  const { uuid_ossp } = jest.requireActual(
    '@electric-sql/pglite/contrib/uuid_ossp',
  );
  const { createPgConfig } = jest.requireActual(
    '@electric-sql/pglite/node-postgres',
  );

  const pglite = new PGlite({ extensions: { uuid_ossp } });
  const pgliteConfig = createPgConfig(pglite);

  class Pool extends pg.Pool {
    constructor() {
      super(pgliteConfig);
    }
  }

  return { ...pg, Pool, pglite };
});

interface ISentMail {
  to: { name: string; address: string };
  from: { name: string; address: string };
  subject: string;
  html: string;
}

const mockSendMail = jest.fn(async (_mail: ISentMail) => ({
  messageId: '<fake-message-id>',
}));

jest.mock('nodemailer', () => ({
  __esModule: true,
  default: {
    createTestAccount: async () => ({
      user: 'fake-user',
      pass: 'fake-pass',
      smtp: { host: 'localhost', port: 587, secure: false },
    }),
    createTransport: () => ({
      sendMail: (mail: ISentMail) => mockSendMail(mail),
    }),
    getTestMessageUrl: () => 'http://localhost/fake-preview',
  },
}));

// O .env de quem está desenvolvendo não deve interferir nos testes.
jest.mock('dotenv/config', () => ({}));

const AVATAR_FILENAME = 'gobarber-test-avatar.png';
const HOUR_IN_MS = 60 * 60 * 1000;

interface ITestUser {
  id: string;
  name: string;
  email: string;
  password: string;
}

let userCount = 0;

async function createUser(): Promise<ITestUser> {
  userCount += 1;

  const data = {
    name: `User ${userCount}`,
    email: `user${userCount}@example.com`,
    password: '123456',
  };

  const response = await request(app).post('/users').send(data);

  return { ...data, id: response.body.id };
}

async function authenticate(email: string, password: string): Promise<string> {
  const response = await request(app)
    .post('/sessions')
    .send({ email, password });

  return response.body.token;
}

async function createAuthenticatedUser(): Promise<{
  user: ITestUser;
  token: string;
}> {
  const user = await createUser();
  const token = await authenticate(user.email, user.password);

  return { user, token };
}

function tokenOfUnknownUser(): string {
  return sign({}, authConfig.jwt.secret, { subject: randomUUID() });
}

// Lê o link do e-mail como um navegador faria (o HTML escapa alguns caracteres).
function resetLinkOf(mail: ISentMail): URL {
  const [, href] = mail.html.match(/<a href="([^"]+)">/) as RegExpMatchArray;

  return new URL(href.replace(/&#x3D;/g, '=').replace(/&amp;/g, '&'));
}

async function requestPasswordReset(email: string): Promise<string> {
  await request(app).post('/password/forgot').send({ email });

  const [mail] = mockSendMail.mock.calls[mockSendMail.mock.calls.length - 1];

  return resetLinkOf(mail).searchParams.get('token') as string;
}

function uploadAvatar(token: string) {
  return request(app)
    .patch('/users/avatar')
    .set('Authorization', `Bearer ${token}`)
    .attach('avatar', Buffer.from('fake image content'), AVATAR_FILENAME);
}

async function removeTestUploads(): Promise<void> {
  const folders = [uploadConfig.tmpFolder, uploadConfig.uploadsFolder];

  await Promise.all(
    folders.map(async folder => {
      const files = await fs.promises.readdir(folder);

      await Promise.all(
        files
          .filter(file => file.endsWith(AVATAR_FILENAME))
          .map(file => fs.promises.unlink(path.resolve(folder, file))),
      );
    }),
  );
}

describe('API', () => {
  beforeAll(async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});

    await databaseConnection;
    await dataSource.runMigrations();
  }, 120000);

  afterAll(async () => {
    await removeTestUploads();
    await dataSource.destroy();
    await jest.requireMock('pg').pglite.close();
  });

  describe('POST /users', () => {
    it('should create a user and never return the password', async () => {
      const response = await request(app).post('/users').send({
        name: 'John Doe',
        email: 'johndoe@example.com',
        password: '123456',
      });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        name: 'John Doe',
        email: 'johndoe@example.com',
      });
      expect(response.body).toHaveProperty('id');
      expect(response.body).not.toHaveProperty('password');
    });

    it('should store the password hashed', async () => {
      const user = await createUser();

      const storedUser = await dataSource
        .getRepository(User)
        .findOneByOrFail({ id: user.id });

      expect(storedUser.password).not.toBe(user.password);
      await expect(compare(user.password, storedUser.password)).resolves.toBe(
        true,
      );
    });

    it('should not create two users with the same email', async () => {
      const user = await createUser();

      const response = await request(app).post('/users').send({
        name: 'Another User',
        email: user.email,
        password: '654321',
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: 'Email address already used.' });
    });
  });

  describe('POST /sessions', () => {
    it('should authenticate and return the user without the password', async () => {
      const user = await createUser();

      const response = await request(app)
        .post('/sessions')
        .send({ email: user.email, password: user.password });

      expect(response.status).toBe(200);
      expect(response.body.user).toMatchObject({
        id: user.id,
        name: user.name,
        email: user.email,
      });
      expect(response.body.user).not.toHaveProperty('password');
    });

    it('should return a JWT of the user that expires in one day', async () => {
      const user = await createUser();

      const token = await authenticate(user.email, user.password);

      const payload = verify(token, authConfig.jwt.secret) as {
        sub: string;
        iat: number;
        exp: number;
      };

      expect(payload.sub).toBe(user.id);
      expect(payload.exp - payload.iat).toBe(24 * 60 * 60);
    });

    it('should not authenticate with a wrong password', async () => {
      const user = await createUser();

      const response = await request(app)
        .post('/sessions')
        .send({ email: user.email, password: 'wrong-password' });

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        status: 'error',
        message: 'Incorrect email/password combination.',
      });
    });

    it('should not authenticate a user that does not exist', async () => {
      const response = await request(app)
        .post('/sessions')
        .send({ email: 'nobody@example.com', password: '123456' });

      expect(response.status).toBe(401);
      expect(response.body.message).toBe(
        'Incorrect email/password combination.',
      );
    });
  });

  describe('authentication', () => {
    it('should refuse a protected route without a token', async () => {
      const response = await request(app).post('/appointments').send({});

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        status: 'error',
        message: 'JWT token is missing',
      });
    });

    it('should refuse a protected route with an invalid token', async () => {
      const response = await request(app)
        .post('/appointments')
        .set('Authorization', 'Bearer not-a-valid-token')
        .send({});

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        status: 'error',
        message: 'Invalid JWT token',
      });
    });

    it('should refuse a token signed with another secret', async () => {
      const token = sign({}, 'another-secret', { subject: randomUUID() });

      const response = await request(app)
        .get('/profile')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Invalid JWT token');
    });
  });

  describe('PATCH /users/avatar', () => {
    it('should save the avatar and serve the file', async () => {
      const { user, token } = await createAuthenticatedUser();

      const response = await uploadAvatar(token);

      expect(response.status).toBe(200);
      expect(response.body.id).toBe(user.id);
      expect(response.body.avatar).toMatch(new RegExp(`-${AVATAR_FILENAME}$`));
      expect(response.body).not.toHaveProperty('password');

      const file = await request(app).get(`/files/${response.body.avatar}`);

      expect(file.status).toBe(200);
      expect(file.body.toString()).toBe('fake image content');
    });

    it('should delete the old avatar when a new one is sent', async () => {
      const { token } = await createAuthenticatedUser();

      const first = await uploadAvatar(token);
      const second = await uploadAvatar(token);

      expect(second.status).toBe(200);
      expect(second.body.avatar).not.toBe(first.body.avatar);

      const oldFile = await request(app).get(`/files/${first.body.avatar}`);
      const newFile = await request(app).get(`/files/${second.body.avatar}`);

      expect(oldFile.status).toBe(404);
      expect(newFile.status).toBe(200);
    });

    it('should require the avatar file', async () => {
      const { token } = await createAuthenticatedUser();

      const response = await request(app)
        .patch('/users/avatar')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Avatar file is missing.');
    });

    it('should require a token', async () => {
      const response = await request(app).patch('/users/avatar');

      expect(response.status).toBe(401);
    });

    it('should refuse a token of a user that does not exist', async () => {
      const response = await uploadAvatar(tokenOfUnknownUser());

      expect(response.status).toBe(401);
      expect(response.body.message).toBe(
        'Only authenticated users can change avatar.',
      );
    });
  });

  describe('POST /password/forgot', () => {
    it('should send the recovery email with a link that has the token', async () => {
      const user = await createUser();

      const response = await request(app)
        .post('/password/forgot')
        .send({ email: user.email });

      expect(response.status).toBe(204);
      expect(mockSendMail).toHaveBeenCalledTimes(1);

      const [mail] = mockSendMail.mock.calls[0];
      const userToken = await dataSource
        .getRepository(UserToken)
        .findOneByOrFail({ user_id: user.id });

      expect(mail.to).toEqual({ name: user.name, address: user.email });
      expect(mail.subject).toBe('[GoBarber] Recuperação de senha');
      expect(mail.html).toContain(`Olá, ${user.name}`);
      expect(resetLinkOf(mail).href).toBe(
        `http://localhost:3000/reset_password?token=${userToken.token}`,
      );
    });

    it('should not send the email to a user that does not exist', async () => {
      const response = await request(app)
        .post('/password/forgot')
        .send({ email: 'nobody@example.com' });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('User does not exists.');
      expect(mockSendMail).not.toHaveBeenCalled();
    });

    it('should answer 400 when the email is not valid', async () => {
      const response = await request(app)
        .post('/password/forgot')
        .send({ email: 'not-an-email' });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Validation failed');
      expect(mockSendMail).not.toHaveBeenCalled();
    });
  });

  describe('POST /password/reset', () => {
    it('should change the password with the token sent by email', async () => {
      const user = await createUser();
      const token = await requestPasswordReset(user.email);

      const response = await request(app).post('/password/reset').send({
        token,
        password: 'new-password',
        password_confirmation: 'new-password',
      });

      expect(response.status).toBe(204);

      const withNewPassword = await request(app)
        .post('/sessions')
        .send({ email: user.email, password: 'new-password' });
      const withOldPassword = await request(app)
        .post('/sessions')
        .send({ email: user.email, password: user.password });

      expect(withNewPassword.status).toBe(200);
      expect(withOldPassword.status).toBe(401);
    });

    it('should accept the token until two hours after it was created', async () => {
      const user = await createUser();
      const token = await requestPasswordReset(user.email);

      const now = Date.now();
      const dateNow = jest
        .spyOn(Date, 'now')
        .mockImplementation(() => now + 2 * HOUR_IN_MS - 60 * 1000);

      const response = await request(app).post('/password/reset').send({
        token,
        password: 'new-password',
        password_confirmation: 'new-password',
      });

      dateNow.mockRestore();

      expect(response.status).toBe(204);
    });

    it('should refuse the token after two hours', async () => {
      const user = await createUser();
      const token = await requestPasswordReset(user.email);

      const now = Date.now();
      const dateNow = jest
        .spyOn(Date, 'now')
        .mockImplementation(() => now + 2 * HOUR_IN_MS + 60 * 1000);

      const response = await request(app).post('/password/reset').send({
        token,
        password: 'new-password',
        password_confirmation: 'new-password',
      });

      dateNow.mockRestore();

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Token expired.');

      const withOldPassword = await request(app)
        .post('/sessions')
        .send({ email: user.email, password: user.password });

      expect(withOldPassword.status).toBe(200);
    });

    it('should refuse a token that does not exist', async () => {
      const response = await request(app).post('/password/reset').send({
        token: randomUUID(),
        password: 'new-password',
        password_confirmation: 'new-password',
      });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('User token does not exists.');
    });

    it('should require the password confirmation to match', async () => {
      const user = await createUser();
      const token = await requestPasswordReset(user.email);

      const response = await request(app).post('/password/reset').send({
        token,
        password: 'new-password',
        password_confirmation: 'another-password',
      });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should require a token in the uuid format', async () => {
      const response = await request(app).post('/password/reset').send({
        token: 'not-a-uuid',
        password: 'new-password',
        password_confirmation: 'new-password',
      });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('GET /profile', () => {
    it('should show the profile of the authenticated user without the password', async () => {
      const { user, token } = await createAuthenticatedUser();

      const response = await request(app)
        .get('/profile')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        id: user.id,
        name: user.name,
        email: user.email,
      });
      expect(response.body).not.toHaveProperty('password');
    });

    it('should require a token', async () => {
      const response = await request(app).get('/profile');

      expect(response.status).toBe(401);
    });

    it('should answer 400 when the user of the token does not exist', async () => {
      const response = await request(app)
        .get('/profile')
        .set('Authorization', `Bearer ${tokenOfUnknownUser()}`);

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('User not found.');
    });
  });

  describe('PUT /profile', () => {
    it('should update the name and the email', async () => {
      const { user, token } = await createAuthenticatedUser();

      const response = await request(app)
        .put('/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'New Name', email: `new-${user.email}` });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        id: user.id,
        name: 'New Name',
        email: `new-${user.email}`,
      });
      expect(response.body).not.toHaveProperty('password');

      const profile = await request(app)
        .get('/profile')
        .set('Authorization', `Bearer ${token}`);

      expect(profile.body.name).toBe('New Name');
      expect(profile.body.email).toBe(`new-${user.email}`);
    });

    it('should not change the email to one used by another user', async () => {
      const anotherUser = await createUser();
      const { user, token } = await createAuthenticatedUser();

      const response = await request(app)
        .put('/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: user.name, email: anotherUser.email });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('E-mail already in use.');
    });

    it('should change the password when the old password is right', async () => {
      const { user, token } = await createAuthenticatedUser();

      const response = await request(app)
        .put('/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: user.name,
          email: user.email,
          old_password: user.password,
          password: 'new-password',
          password_confirmation: 'new-password',
        });

      expect(response.status).toBe(200);

      const withNewPassword = await request(app)
        .post('/sessions')
        .send({ email: user.email, password: 'new-password' });
      const withOldPassword = await request(app)
        .post('/sessions')
        .send({ email: user.email, password: user.password });

      expect(withNewPassword.status).toBe(200);
      expect(withOldPassword.status).toBe(401);
    });

    it('should not change the password without the old password', async () => {
      const { user, token } = await createAuthenticatedUser();

      const response = await request(app)
        .put('/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: user.name,
          email: user.email,
          password: 'new-password',
          password_confirmation: 'new-password',
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe(
        'You need to inform the old password to set a new password.',
      );
    });

    it('should not change the password with a wrong old password', async () => {
      const { user, token } = await createAuthenticatedUser();

      const response = await request(app)
        .put('/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: user.name,
          email: user.email,
          old_password: 'wrong-password',
          password: 'new-password',
          password_confirmation: 'new-password',
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Old password does not match.');
    });

    it('should require the password confirmation to match', async () => {
      const { user, token } = await createAuthenticatedUser();

      const response = await request(app)
        .put('/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: user.name,
          email: user.email,
          old_password: user.password,
          password: 'new-password',
          password_confirmation: 'another-password',
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should require the name and a valid email', async () => {
      const { token } = await createAuthenticatedUser();

      const response = await request(app)
        .put('/profile')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'not-an-email' });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should answer 400 when the user of the token does not exist', async () => {
      const response = await request(app)
        .put('/profile')
        .set('Authorization', `Bearer ${tokenOfUnknownUser()}`)
        .send({ name: 'Nobody', email: 'nobody@example.com' });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('User not found.');
    });
  });

  describe('POST /appointments', () => {
    it('should create the appointment at the start of the hour', async () => {
      const { user, token } = await createAuthenticatedUser();

      const response = await request(app)
        .post('/appointments')
        .set('Authorization', `Bearer ${token}`)
        .send({ provider_id: user.id, date: '2030-01-10T13:20:35.000Z' });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        provider_id: user.id,
        date: '2030-01-10T13:00:00.000Z',
      });
      expect(response.body).toHaveProperty('id');

      const appointment = await dataSource
        .getRepository(Appointment)
        .findOneByOrFail({ id: response.body.id });

      expect(appointment.date.toISOString()).toBe('2030-01-10T13:00:00.000Z');
      expect(appointment.provider_id).toBe(user.id);
    });

    it('should not create two appointments in the same hour', async () => {
      const { user, token } = await createAuthenticatedUser();

      const first = await request(app)
        .post('/appointments')
        .set('Authorization', `Bearer ${token}`)
        .send({ provider_id: user.id, date: '2030-01-11T09:00:00.000Z' });

      const second = await request(app)
        .post('/appointments')
        .set('Authorization', `Bearer ${token}`)
        .send({ provider_id: user.id, date: '2030-01-11T09:45:00.000Z' });

      expect(first.status).toBe(200);
      expect(second.status).toBe(400);
      expect(second.body).toEqual({
        status: 'error',
        message: 'This appointment is already booked',
      });
    });

    it('should create appointments in different hours', async () => {
      const { user, token } = await createAuthenticatedUser();

      const first = await request(app)
        .post('/appointments')
        .set('Authorization', `Bearer ${token}`)
        .send({ provider_id: user.id, date: '2030-01-12T09:00:00.000Z' });

      const second = await request(app)
        .post('/appointments')
        .set('Authorization', `Bearer ${token}`)
        .send({ provider_id: user.id, date: '2030-01-12T10:00:00.000Z' });

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
    });
  });

  describe('dates', () => {
    it('should store the creation date as the real moment, in any timezone', async () => {
      const user = await createUser();
      await requestPasswordReset(user.email);

      const storedUser = await dataSource
        .getRepository(User)
        .findOneByOrFail({ id: user.id });
      const userToken = await dataSource
        .getRepository(UserToken)
        .findOneByOrFail({ user_id: user.id });

      const minute = 60 * 1000;

      expect(
        Math.abs(storedUser.created_at.getTime() - Date.now()),
      ).toBeLessThan(minute);
      expect(
        Math.abs(userToken.created_at.getTime() - Date.now()),
      ).toBeLessThan(minute);
    });
  });

  describe('unexpected errors', () => {
    it('should answer 500 without leaking the error details', async () => {
      // Sem corpo na requisição o controller quebra com um erro que não é AppError.
      const response = await request(app).post('/sessions');

      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        status: 'error',
        message: 'Internal server error',
      });
    });
  });
});
