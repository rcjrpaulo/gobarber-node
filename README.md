# GoBarber API (Node.js)

API do GoBarber, um sistema de agendamento para barbearias. É um exercício do
bootcamp GoStack da Rocketseat, feito em 2020 e atualizado em dezembro de 2026
para as versões atuais do Node e das bibliotecas.

O que a API faz hoje: cadastro de usuário, login com JWT, upload de avatar,
recuperação de senha por e-mail e criação de agendamentos.

## Stack atual

- Node.js 24 e TypeScript 6
- Express 5
- TypeORM 1.x com Postgres (`pg`)
- tsyringe (injeção de dependência)
- JWT (`jsonwebtoken`), `bcryptjs`, `multer`, `celebrate`
- Nodemailer (conta de teste do Ethereal) com template Handlebars
- Jest 30 com `ts-jest`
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

| Método | Rota               | O que faz                                   | Precisa de token |
| ------ | ------------------ | ------------------------------------------- | ---------------- |
| POST   | `/users`           | Cria um usuário                             | Não              |
| POST   | `/sessions`        | Faz login e devolve o token JWT             | Não              |
| PATCH  | `/users/avatar`    | Envia o avatar (campo `avatar`, multipart)  | Sim              |
| POST   | `/password/forgot` | Envia o e-mail de recuperação de senha      | Não              |
| POST   | `/password/reset`  | Troca a senha usando o token do e-mail      | Não              |
| POST   | `/appointments`    | Cria um agendamento                         | Sim              |
| GET    | `/files/:arquivo`  | Serve os avatares enviados                  | Não              |

## Como testar

```sh
yarn test        # testes unitários (Jest), com relatório de cobertura
yarn typecheck   # checagem de tipos
yarn lint        # ESLint + Prettier
```

Os testes usam repositórios e provedores falsos, então não precisam de banco
nem de internet.
