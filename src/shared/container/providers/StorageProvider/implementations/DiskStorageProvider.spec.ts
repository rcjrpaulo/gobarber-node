import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

import uploadConfig from '@config/uploads';

import DiskStorageProvider from './DiskStorageProvider';

const file = `${randomUUID()}-disk-storage-provider-test.txt`;
const tmpPath = path.resolve(uploadConfig.tmpFolder, file);
const uploadsPath = path.resolve(uploadConfig.uploadsFolder, file);

describe('DiskStorageProvider', () => {
  beforeEach(async () => {
    await fs.promises.mkdir(uploadConfig.uploadsFolder, { recursive: true });
    await fs.promises.writeFile(tmpPath, 'file content');
  });

  afterEach(async () => {
    await fs.promises.rm(tmpPath, { force: true });
    await fs.promises.rm(uploadsPath, { force: true });
  });

  it('should move the file from the temporary folder to the uploads folder', async () => {
    const storageProvider = new DiskStorageProvider();

    const savedFile = await storageProvider.saveFile(file);

    expect(savedFile).toBe(file);
    expect(fs.existsSync(tmpPath)).toBe(false);
    expect(fs.readFileSync(uploadsPath, 'utf-8')).toBe('file content');
  });

  it('should delete a saved file', async () => {
    const storageProvider = new DiskStorageProvider();

    await storageProvider.saveFile(file);
    await storageProvider.deleteFile(file);

    expect(fs.existsSync(uploadsPath)).toBe(false);
  });

  it('should do nothing when the file to delete does not exist', async () => {
    const storageProvider = new DiskStorageProvider();

    await expect(
      storageProvider.deleteFile('file-that-does-not-exist.txt'),
    ).resolves.toBeUndefined();
  });
});
