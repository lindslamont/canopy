/**
 * Migration 004: Create media_asset table
 * Stores metadata for objects in S3-compatible storage. Never stores raw file bytes.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = function (pgm) {
  pgm.createTable('media_asset', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    owner_user_id: {
      type: 'uuid',
      notNull: true,
      references: '"user_profile"',
      onDelete: 'RESTRICT',
      comment: 'FK to user_profile.id — the uploading user',
    },
    kind: {
      type: 'text',
      notNull: true,
      comment: 'IMAGE | AUDIO | VIDEO',
    },
    status: {
      type: 'text',
      notNull: true,
      comment: 'UPLOAD_REQUESTED | UPLOADED | PROCESSING | READY | FAILED | DELETED',
    },
    bucket: {
      type: 'text',
      notNull: true,
    },
    object_key: {
      type: 'text',
      notNull: true,
    },
    thumbnail_object_key: {
      type: 'text',
      notNull: false,
    },
    content_type: {
      type: 'text',
      notNull: true,
      comment: 'MIME type e.g. image/jpeg',
    },
    byte_size: {
      type: 'bigint',
      notNull: true,
    },
    checksum_sha256: {
      type: 'text',
      notNull: false,
    },
    width: {
      type: 'integer',
      notNull: false,
    },
    height: {
      type: 'integer',
      notNull: false,
    },
    duration_ms: {
      type: 'integer',
      notNull: false,
    },
    failure_reason: {
      type: 'text',
      notNull: false,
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

  // Constraints
  pgm.addConstraint('media_asset', 'media_asset_kind_check', {
    check: "kind in ('IMAGE', 'AUDIO', 'VIDEO')",
  });
  pgm.addConstraint('media_asset', 'media_asset_status_check', {
    check: "status in ('UPLOAD_REQUESTED', 'UPLOADED', 'PROCESSING', 'READY', 'FAILED', 'DELETED')",
  });
  pgm.addConstraint('media_asset', 'media_asset_byte_size_positive', {
    check: 'byte_size > 0',
  });
  pgm.addConstraint('media_asset', 'media_asset_bucket_key_unique', {
    unique: ['bucket', 'object_key'],
  });

  // Indexes
  pgm.createIndex('media_asset', ['owner_user_id', { name: 'created_at', sort: 'DESC' }], {
    name: 'idx_media_asset_owner_created',
  });
  pgm.createIndex('media_asset', ['status', { name: 'updated_at' }], {
    name: 'idx_media_asset_status_updated',
  });
  // Partial index for active upload lifecycle states
  pgm.createIndex('media_asset', 'status', {
    name: 'idx_media_asset_active_status',
    where: "status in ('UPLOAD_REQUESTED', 'UPLOADED', 'PROCESSING')",
  });
};

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = function (pgm) {
  pgm.dropTable('media_asset');
};
