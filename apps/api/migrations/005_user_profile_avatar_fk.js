/**
 * Migration 005: Add avatar_media_asset_id FK column to user_profile
 * Deferred from migration 002 because media_asset did not exist yet.
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = function (pgm) {
  pgm.addColumn('user_profile', {
    avatar_media_asset_id: {
      type: 'uuid',
      notNull: false,
      references: '"media_asset"',
      onDelete: 'SET NULL',
      comment: 'Optional FK to media_asset.id for profile avatar image',
    },
  });
};

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = function (pgm) {
  pgm.dropColumn('user_profile', 'avatar_media_asset_id');
};
