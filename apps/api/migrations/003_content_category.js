/**
 * Migration 003: Create content_category table
 * Stores dynamic categories used for map filters and content creation.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = function (pgm) {
  pgm.createTable('content_category', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    slug: {
      // citext: case-insensitive stable identifier
      type: 'citext',
      notNull: true,
      unique: true,
      comment: 'Stable slug identifier used in seeds and admin tooling',
    },
    name: {
      type: 'text',
      notNull: true,
      comment: 'Display name shown in UI',
    },
    description: {
      type: 'text',
      notNull: false,
    },
    color: {
      type: 'text',
      notNull: true,
      comment: 'UI color token or hex value',
    },
    icon: {
      type: 'text',
      notNull: false,
      comment: 'Optional icon token',
    },
    is_active: {
      type: 'boolean',
      notNull: true,
      default: true,
    },
    sort_order: {
      type: 'integer',
      notNull: true,
      default: 0,
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
    updated_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  // Composite index for category list queries ordered by sort_order then name
  pgm.createIndex('content_category', ['is_active', 'sort_order', 'name'], {
    name: 'idx_content_category_list',
  });
};

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = function (pgm) {
  pgm.dropTable('content_category');
};
