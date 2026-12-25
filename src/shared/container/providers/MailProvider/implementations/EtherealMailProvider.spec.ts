import 'reflect-metadata';
import nodemailer from 'nodemailer';

import FakeMailTemplateProvider from '@shared/container/providers/MailTemplateProvider/fakes/FakeMailTemplateProvider';

import EtherealMailProvider from './EtherealMailProvider';

jest.mock('nodemailer', () => ({
  __esModule: true,
  default: {
    createTestAccount: jest.fn(),
    createTransport: jest.fn(),
    getTestMessageUrl: jest.fn(),
  },
}));

const mockedNodemailer = jest.mocked(nodemailer);
const sendMail = jest.fn();

const message = {
  to: { name: 'John Doe', email: 'johndoe@example.com' },
  subject: 'Subject',
  templateData: { file: 'template.hbs', variables: {} },
};

// O provider cria a conta de teste sem esperar no construtor.
const waitForTestAccount = () =>
  new Promise(resolve => {
    setImmediate(resolve);
  });

describe('EtherealMailProvider', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});

    mockedNodemailer.createTestAccount.mockResolvedValue({
      user: 'ethereal-user',
      pass: 'ethereal-pass',
      smtp: { host: 'smtp.ethereal.email', port: 587, secure: false },
    } as never);
    mockedNodemailer.createTransport.mockReturnValue({ sendMail } as never);
    sendMail.mockResolvedValue({ messageId: '<message-id>' });
  });

  it('should connect to the SMTP server of the Ethereal test account', async () => {
    new EtherealMailProvider(new FakeMailTemplateProvider());
    await waitForTestAccount();

    expect(mockedNodemailer.createTransport).toHaveBeenCalledWith({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: { user: 'ethereal-user', pass: 'ethereal-pass' },
    });
  });

  it('should send the mail with the parsed template, from the GoBarber team by default', async () => {
    const mailProvider = new EtherealMailProvider(
      new FakeMailTemplateProvider(),
    );
    await waitForTestAccount();

    await mailProvider.sendMail(message);

    expect(sendMail).toHaveBeenCalledWith({
      from: { name: 'Equipe GoBarber', address: 'equipe@gobarber.com' },
      to: { name: 'John Doe', address: 'johndoe@example.com' },
      subject: 'Subject',
      html: 'Mail content',
    });
  });

  it('should send the mail from another sender when one is informed', async () => {
    const mailProvider = new EtherealMailProvider(
      new FakeMailTemplateProvider(),
    );
    await waitForTestAccount();

    await mailProvider.sendMail({
      ...message,
      from: { name: 'Support', email: 'support@example.com' },
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: { name: 'Support', address: 'support@example.com' },
      }),
    );
  });

  it('should keep running and log the error when the test account cannot be created', async () => {
    const error = new Error('Ethereal is offline');
    mockedNodemailer.createTestAccount.mockRejectedValue(error);

    new EtherealMailProvider(new FakeMailTemplateProvider());
    await waitForTestAccount();

    expect(mockedNodemailer.createTransport).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      'Could not create the Ethereal test account:',
      error,
    );
  });
});
