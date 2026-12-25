import { MigrationInterface, QueryRunner } from 'typeorm';

const tables = ['users', 'appointments', 'user_tokens'];
const columns = ['created_at', 'updated_at'];

/**
 * As colunas created_at/updated_at eram `timestamp` sem fuso. O banco gravava
 * a hora dele (now()) e a API lia como se fosse a hora local, então as datas
 * saíam erradas pela diferença de fuso entre os dois (3 horas no Brasil). Isso
 * mudava o prazo de 2 horas do token de recuperação de senha.
 */
export default class AlterTimestampsToTimestampWithTimeZone1798156800000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of tables) {
      for (const column of columns) {
        await queryRunner.query(
          `ALTER TABLE "${table}" ALTER COLUMN "${column}" TYPE timestamp with time zone`,
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of tables) {
      for (const column of columns) {
        await queryRunner.query(
          `ALTER TABLE "${table}" ALTER COLUMN "${column}" TYPE timestamp`,
        );
      }
    }
  }
}
