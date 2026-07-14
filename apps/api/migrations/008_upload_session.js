/**
 * Migration 008: Create upload_session table
 * Tracks short-lived signed upload handshakes for direct-to-object-storage uploads.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = function (pgm) {
  pgm.createTable('upload_session', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    media_asset_id: {
      type: 'uuid',
      notNull: true,
      references: '"media_asset"',
      onDelete: 'CASCADE',
    },
    owner_user_id: {
      type: 'uuid',
      notNull: true,
      references: '"user_profile"',
      onDelete: 'RESTRICT',
    },
    required_headers: {
      type: 'jsonb',
      notNull: false,
      comment: 'Optional headers the client must include with the presigned PUT request',
    },
    expires_at: {
      type: 'timestamptz',
      notNull: true,
    },
    completed_at: {
      type: 'timestamptz',
      notNull: false,
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  // Only one active (incomplete) upload session per media asset at a time
  pgm.addConstraint('upload_session', 'upload_session_media_asset_unique_active', {
    unique: ['media_asset_id'],
  });

  // Index for rate limiting and auditing per user
  pgm.createIndex('upload_session', [{ name: 'owner_user_id' }, { name: 'created_at', sort: 'DESC' }], {
    name: 'idx_upload_session_owner_created',
  });

  // Index for cleanup job scanning expired sessions
  pgm.createIndex('upload_session', 'expires_at', {
    name: 'idx_upload_session_expires_at',
  });
};

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = function (pgm) {
  pgm.dropTable('upload_session');
};
