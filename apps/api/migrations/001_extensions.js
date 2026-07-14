/**
 * Migration 001: Enable required PostgreSQL extensions
 * - postgis: geospatial types and functions
 * - citext: case-insensitive text (used for username, slug)
 * - pgcrypto: gen_random_uuid() for primary keys
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = function (pgm) {
  pgm.createExtension('postgis', { ifNotExists: true });
  pgm.createExtension('citext', { ifNotExists: true });
  pgm.createExtension('pgcrypto', { ifNotExists: true });
};

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = function (pgm) {
  // Extensions are intentionally not dropped on rollback — other objects depend on them
  // and dropping them is destructive.  A fresh DB drop handles cleanup in dev.
};
