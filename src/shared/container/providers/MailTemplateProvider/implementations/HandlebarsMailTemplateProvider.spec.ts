import path from 'path';

import HandlebarsMailTemplateProvider from './HandlebarsMailTemplateProvider';

const forgotPasswordTemplate = path.resolve(
  __dirname,
  '..',
  '..',
  '..',
  '..',
  '..',
  'modules',
  'users',
  'views',
  'forgot_password.hbs',
);

describe('HandlebarsMailTemplateProvider', () => {
  it('should fill the forgot password template with the name and the link', async () => {
    const mailTemplateProvider = new HandlebarsMailTemplateProvider();

    const html = await mailTemplateProvider.parse({
      file: forgotPasswordTemplate,
      variables: {
        name: 'John Doe',
        link: 'http://localhost:3000/reset_password',
      },
    });

    expect(html).toContain('Olá, John Doe');
    expect(html).toContain('<a href="http://localhost:3000/reset_password">');
    expect(html).not.toContain('{{');
  });

  it('should escape HTML sent in the variables', async () => {
    const mailTemplateProvider = new HandlebarsMailTemplateProvider();

    const html = await mailTemplateProvider.parse({
      file: forgotPasswordTemplate,
      variables: {
        name: '<script>alert(1)</script>',
        link: 'http://localhost:3000/reset_password',
      },
    });

    expect(html).not.toContain('<script>');
  });

  it('should fail when the template file does not exist', async () => {
    const mailTemplateProvider = new HandlebarsMailTemplateProvider();

    await expect(
      mailTemplateProvider.parse({
        file: path.resolve(__dirname, 'template-that-does-not-exist.hbs'),
        variables: {},
      }),
    ).rejects.toThrow();
  });
});
