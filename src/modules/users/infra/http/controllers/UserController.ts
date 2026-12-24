import { Request, Response } from 'express';
import { container } from 'tsyringe';
import CreateUserService from '@modules/users/services/CreateUserService';

export default class UserController {
  public async create(request: Request, response: Response): Promise<Response> {
    try {
      const { name, email, password } = request.body;

      const createUser = container.resolve(CreateUserService);

      const user = await createUser.execute({
        name,
        email,
        password,
      });

      const { password: _, ...userWithoutPassword } = user;

      return response.json(userWithoutPassword);
    } catch (error) {
      return response.status(400).json({ error: (error as Error).message });
    }
  }
}
