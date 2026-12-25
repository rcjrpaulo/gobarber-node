# GoBarber API (Node.js)

API do GoBarber, um sistema de agendamento para barbearias. É um exercício do
bootcamp GoStack da Rocketseat, feito em 2020 e atualizado em dezembro de 2026
para as versões atuais do Node e das bibliotecas.

O que a API faz hoje: cadastro de usuário, login com JWT, perfil, upload de
avatar, recuperação de senha por e-mail e criação de agendamentos.

## Stack atual

- Node.js 24 e TypeScript 6
- Express 5
- TypeORM 1.x com Postgres (`pg`)
- tsyringe (injeção de dependência)
- JWT (`jsonwebtoken`), `bcryptjs`, `multer`, `celebrate`, `class-transformer`
- Nodemailer (conta de teste do Ethereal) com template Handlebars
- Jest 30 com `ts-jest`, `supertest` e PGlite (Postgres em memória nos testes)
- ESLint 10 (flat config) com Prettier 3
- Yarn 1 (classic)

## Como rodar

1. Instale as dependências:

   ```sh
   yarn
   ```

2. Copie o arquivo de exemplo e preencha os valores (segredo do JWT e dados do
   banco):

   ```sh
   cp .env.example .env
   ```

3. Suba um Postgres. Com Docker, por exemplo:

   ```sh
   docker run -d --name gobarber-postgres \
     -e POSTGRES_PASSWORD=<a mesma senha do DB_PASS> \
     -e POSTGRES_DB=gostack_gobarber \
     -p 5432:5432 postgres
   ```

4. Rode as migrations:

   ```sh
   yarn migration:run
   ```

5. Inicie a API em modo de desenvolvimento (reinicia ao salvar):

   ```sh
   yarn dev:server
   ```

   Ou gere o build e rode o JavaScript compilado:

   ```sh
   yarn build
   yarn start
   ```

A API sobe em `http://localhost:3333` (ou na porta da variável `PORT`).

## Rotas

| Método | Rota               | O que faz                                  | Precisa de token |
| ------ | ------------------ | ------------------------------------------ | ---------------- |
| POST   | `/users`           | Cria um usuário                            | Não              |
| POST   | `/sessions`        | Faz login e devolve o token JWT            | Não              |
| GET    | `/profile`         | Mostra os dados do usuário logado          | Sim              |
| PUT    | `/profile`         | Atualiza nome, e-mail e senha              | Sim              |
| PATCH  | `/users/avatar`    | Envia o avatar (campo `avatar`, multipart) | Sim              |
| POST   | `/password/forgot` | Envia o e-mail de recuperação de senha     | Não              |
| POST   | `/password/reset`  | Troca a senha usando o token do e-mail     | Não              |
| POST   | `/appointments`    | Cria um agendamento                        | Sim              |
| GET    | `/files/:arquivo`  | Serve os avatares enviados                 | Não              |

O token vai no cabeçalho `Authorization: Bearer <token>`.

## Regras de negócio

Cada regra aponta para o arquivo onde ela está no código (dentro de `src/`).

### Usuários

- Não podem existir dois usuários com o mesmo e-mail
  (`modules/users/services/CreateUserService.ts`).
- A senha é guardada com hash (bcrypt), nunca em texto puro
  (`CreateUserService.ts`, `providers/HashProvider/implementations/BCryptHashProvider.ts`).
- A senha nunca volta nas respostas da API (controllers em
  `modules/users/infra/http/controllers` e `@Exclude` em
  `modules/users/infra/typeorm/entities/User.ts`).

### Login

- Só entra quem informa um e-mail cadastrado e a senha certa. O erro é o mesmo
  nos dois casos, para não revelar se o e-mail existe
  (`modules/users/services/AuthenticateUserService.ts`).
- O login devolve um token JWT do usuário, que vale 1 dia
  (`AuthenticateUserService.ts`, `config/auth.ts`).
- Rotas protegidas exigem o token. Sem token, ou com token inválido, a resposta
  é 401 (`modules/users/infra/http/middlewares/ensureAuthenticated.ts`).

### Perfil

- O usuário só vê e altera o próprio perfil, o do token
  (`modules/users/infra/http/controllers/ProfileController.ts`).
- Nome e e-mail são obrigatórios (`modules/users/infra/http/routes/profile.routes.ts`).
- O e-mail não pode ser trocado para um que já é de outro usuário
  (`modules/users/services/UpdateProfileService.ts`).
- Para trocar a senha é preciso informar a senha antiga, e ela tem que estar
  certa. A confirmação tem que ser igual à senha nova
  (`UpdateProfileService.ts`, `profile.routes.ts`).

### Avatar

- Só um usuário logado e existente troca o avatar
  (`modules/users/services/UpdateUserAvatarService.ts`).
- Ao enviar um avatar novo, o arquivo antigo é apagado
  (`UpdateUserAvatarService.ts`,
  `shared/container/providers/StorageProvider/implementations/DiskStorageProvider.ts`).
- O arquivo é obrigatório. Ele fica em `tmp/uploads` e é servido em `/files`
  (`UserAvatarController.ts`, `config/uploads.ts`, `shared/infra/http/app.ts`).

### Recuperação de senha

- O e-mail de recuperação só é enviado para um e-mail cadastrado
  (`modules/users/services/SendForgotPasswordEmailService.ts`).
- Cada pedido gera um token novo, que vai no link do e-mail
  (`SendForgotPasswordEmailService.ts`, `modules/users/views/forgot_password.hbs`).
- O token vale 2 horas a partir da criação
  (`modules/users/services/ResetPasswordService.ts`).
- Token que não existe, ou de um usuário que não existe, é recusado
  (`ResetPasswordService.ts`).
- A senha nova precisa vir com a confirmação igual, e é guardada com hash
  (`modules/users/infra/http/routes/password.routes.ts`, `ResetPasswordService.ts`).

### Agendamentos

- Só um usuário logado cria agendamento
  (`modules/appointments/infra/http/routes/appointments.routes.ts`).
- O horário é sempre ajustado para o início da hora: 13:20 vira 13:00
  (`modules/appointments/services/CreateAppointmentService.ts`).
- Não podem existir dois agendamentos na mesma hora. A checagem é só pela
  data, então vale para todos os prestadores (`CreateAppointmentService.ts`).

### Erros

- Regra quebrada: resposta 400 (ou 401 nos casos de login e token) com
  `{ "status": "error", "message": "..." }` (`shared/errors/AppError.ts`,
  `shared/infra/http/app.ts`). A criação de usuário responde 400 com
  `{ "error": "..." }` (`UserController.ts`).
- Dados inválidos nas rotas com validação: resposta 400 do `celebrate`
  (`shared/infra/http/app.ts`).
- Erro inesperado: resposta 500 genérica, sem detalhes (`shared/infra/http/app.ts`).

## Como testar

```sh
yarn test        # todos os testes (Jest), com relatório de cobertura
yarn typecheck   # checagem de tipos
yarn lint        # ESLint + Prettier
```

Os testes não precisam de banco, Docker nem internet:

- Os testes dos services usam repositórios e provedores falsos.
- `src/shared/infra/http/app.spec.ts` testa a API inteira (rotas, validação,
  repositórios e migrations) com o `supertest` e um Postgres em memória
  (PGlite). O envio de e-mail é trocado por um transporte falso.

O `yarn test` falha se a cobertura ficar abaixo de 99% em linhas, funções,
branches ou statements (`coverageThreshold` no `jest.config.js`). O relatório
completo em HTML fica em `coverage/lcov-report/index.html`. Para rodar um
arquivo só, sem a conta de cobertura: `yarn test <arquivo> --coverage=false`.

Ficam fora da conta de cobertura só as migrations e o `server.ts`, que apenas
chama o `listen`.
