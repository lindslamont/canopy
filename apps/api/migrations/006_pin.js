/**
 * Migration 006: Create pin table with PostGIS geography column and indexes
 * Stores the geospatial marker and top-level ownership/category metadata.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = function (pgm) {
  pgm.createTable('pin', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    creator_user_id: {
      type: 'uuid',
      notNull: true,
      references: '"user_profile"',
      onDelete: 'RESTRICT',
    },
    category_id: {
      type: 'uuid',
      notNull: true,
      references: '"content_category"',
      onDelete: 'RESTRICT',
    },
    title: {
      type: 'text',
      notNull: false,
    },
    visibility: {
      type: 'text',
      notNull: true,
      default: "'PUBLIC'",
      comment: 'PUBLIC | PRIVATE',
    },
    // geography(Point, 4326) — WGS84 lon/lat stored as a PostGIS geography type
    // NOTE: node-pg-migrate passes this through as a raw type string
    location: {
      type: 'geography(Point,4326)',
      notNull: true,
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
    deleted_at: {
      type: 'timestamptz',
      notNull: false,
    },
  });

  // Visibility constraint
  pgm.addConstraint('pin', 'pin_visibility_check', {
    check: "visibility in ('PUBLIC', 'PRIVATE')",
  });

  // GiST index on location for viewport queries (all pins)
  pgm.sql(`
    CREATE INDEX idx_pin_location_gist
    ON pin
    USING GIST (location);
  `);

  // Partial GiST index for common public map reads — excludes soft-deleted and private pins
  pgm.sql(`
    CREATE INDEX idx_pin_location_public_gist
    ON pin
    USING GIST (location)
    WHERE deleted_at IS NULL AND visibility = 'PUBLIC';
  `);

  // Btree indexes for creator and category list queries
  pgm.createIndex('pin', [{ name: 'creator_user_id' }, { name: 'created_at', sort: 'DESC' }], {
    name: 'idx_pin_creator_created',
  });
  pgm.createIndex('pin', [{ name: 'category_id' }, { name: 'created_at', sort: 'DESC' }], {
    name: 'idx_pin_category_created',
  });
  pgm.createIndex('pin', [{ name: 'visibility' }, { name: 'created_at', sort: 'DESC' }], {
    name: 'idx_pin_visibility_created',
  });
};

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = function (pgm) {
  pgm.dropTable('pin');
};
