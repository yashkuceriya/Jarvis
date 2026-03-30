import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('tool_traces', (table) => {
    table.bigIncrements('id').primary();
    table.text('session_id').notNullable().references('id').inTable('sessions');
    table.bigInteger('message_id').references('id').inTable('conversation_messages');
    table.text('tool_name').notNullable();
    table.jsonb('input').notNullable();
    table.text('output');
    table.text('evidence_url');
    table.integer('duration_ms');
    table.boolean('success').notNullable().defaultTo(true);
    table.text('error');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['session_id', 'created_at']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('tool_traces');
}
