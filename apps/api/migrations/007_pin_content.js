/**
 * Migration 007: Create pin_content table
 * Stores ordered content items belonging to a pin (text, image, audio, video).
 */

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.up = function (pgm) {
  pgm.createTable('pin_content', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    pin_id: {
      type: 'uuid',
      notNull: true,
      references: '"pin"',
      // Cascade is used for physical deletes by maintenance jobs; user actions soft-delete the parent pin
      onDelete: 'CASCADE',
    },
    kind: {
      type: 'text',
      notNull: true,
      comment: 'IMAGE | AUDIO | VIDEO | TEXT',
    },
    text_body: {
      type: 'text',
      notNull: false,
      comment: 'Required when kind = TEXT',
    },
    media_asset_id: {
      type: 'uuid',
      notNull: false,
      references: '"media_asset"',
      onDelete: 'RESTRICT',
      comment: 'Required when kind in (IMAGE, AUDIO, VIDEO)',
    },
    caption: {
      type: 'text',
      notNull: false,
    },
    sort_order: {
      type: 'integer',
      notNull: true,
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  // kind must be a valid content type
  pgm.addConstraint('pin_content', 'pin_content_kind_check', {
    check: "kind in ('IMAGE', 'AUDIO', 'VIDEO', 'TEXT')",
  });

  // TEXT kind: must have text_body, must NOT have media_asset_id
  pgm.addConstraint('pin_content', 'pin_content_text_requires_body', {
    check: "kind <> 'TEXT' or (text_body is not null and media_asset_id is null)",
  });

  // Media kinds: must have media_asset_id, must NOT have text_body as the only content
  pgm.addConstraint('pin_content', 'pin_content_media_requires_asset', {
    check: "kind not in ('IMAGE', 'AUDIO', 'VIDEO') or media_asset_id is not null",
  });

  // text_body length limit — also enforced in API validation
  pgm.addConstraint('pin_content', 'pin_content_text_body_length', {
    check: 'text_body is null or length(text_body) <= 1000',
  });

  // Unique sort order per pin
  pgm.addConstraint('pin_content', 'pin_content_pin_sort_unique', {
    unique: ['pin_id', 'sort_order'],
  });

  // Index for detail reads ordered by sort
  pgm.createIndex('pin_content', ['pin_id', { name: 'sort_order' }], {
    name: 'idx_pin_content_pin_sort',
  });

  // Index for media ownership and cleanup checks
  pgm.createIndex('pin_content', 'media_asset_id', {
    name: 'idx_pin_content_media_asset',
    where: 'media_asset_id is not null',
  });
};

/** @param {import('node-pg-migrate').MigrationBuilder} pgm */
exports.down = function (pgm) {
  pgm.dropTable('pin_content');
};
