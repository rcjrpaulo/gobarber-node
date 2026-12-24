import { Request, Response } from 'express';
import { container } from 'tsyringe';
import UpdateUserAvatarService from '@modules/users/services/UpdateUserAvatarService';
import AppError from '@shared/errors/AppError';

export default class UserAvatarController {
  public async update(request: Request, response: Response): Promise<Response> {
    if (!request.file) {
      throw new AppError('Avatar file is missing.');
    }

    const updateUserAvatar = container.resolve(UpdateUserAvatarService);
    const user_id = request.user.id;
    const avatarFilename = request.file.filename;
    const user = await updateUserAvatar.execute({ user_id, avatarFilename });

    const { password: _, ...userWithoutPassword } = user;

    return response.json(userWithoutPassword);
  }
}
