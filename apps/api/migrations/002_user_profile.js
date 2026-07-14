/**
 * Migration 002: Create user_profile table
 * Stores platform-owned profile data for identities managed by the OIDC provider.
 * avatar_media_asset_id FK is deferred to migration 005 (after media_asset exists).
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = function (pgm) {
  pgm.createTable('user_profile', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    auth_subject: {
      type: 'text',
      notNull: true,
      unique: true,
      comment: 'Unique OIDC subject from JWT sub claim',
    },
    username: {
      // citext provides case-insensitive comparison and uniqueness
      type: 'citext',
      notNull: true,
      unique: true,
      comment: 'Unique case-insensitive public handle',
    },
    display_name: {
      type: 'text',
      notNull: false,
    },
    bio: {
      type: 'text',
      notNull: false,
      comment: 'Optional biography; max 500 chars enforced by API and check constraint',
    },
    // avatar_media_asset_id added as FK in migration 005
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
      comment: 'Soft delete timestamp',
    },
  });

  // bio length constraint — also enforced in API validation
  pgm.addConstraint('user_profile', 'user_profile_bio_length', {
    check: "bio is null or length(bio) <= 500",
  });

  // Index for soft-delete filtering
  pgm.createIndex('user_profile', 'deleted_at', { name: 'idx_user_profile_deleted_at' });
};

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = function (pgm) {
  pgm.dropTable('user_profile');
};
