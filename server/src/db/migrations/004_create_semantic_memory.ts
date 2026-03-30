import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS vector');

  await knex.schema.createTable('semantic_memory', (table) => {
    table.bigIncrements('id').primary();
    table.text('user_id').notNullable().index();
    table.text('content').notNullable();
    table.text('category').notNullable(); // fact, preference, summary, context
    table.text('source_session').references('id').inTable('sessions');
    table.jsonb('metadata').defaultTo('{}');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('expires_at', { useTz: true });
  });

  // Add vector column separately (Knex doesn't natively support vector type)
  await knex.raw('ALTER TABLE semantic_memory ADD COLUMN embedding vector(1536) NOT NULL');
  await knex.raw(`
    CREATE INDEX idx_memory_embedding ON semantic_memory
    USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('semantic_memory');
}
