import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('conversation_messages', (table) => {
    table.bigIncrements('id').primary();
    table.text('session_id').notNullable().references('id').inTable('sessions');
    table.text('role').notNullable();
    table.text('content').notNullable();
    table.text('tool_name');
    table.text('tool_call_id');
    table.jsonb('tool_input');
    table.integer('latency_ms');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['session_id', 'created_at']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('conversation_messages');
}
