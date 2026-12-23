exports.up = function (pgm) {
  pgm.addColumn('media_asset', { cleanup_pending_at: { type: 'timestamptz' } });
  pgm.createIndex('media_asset', 'cleanup_pending_at', {
    name: 'idx_media_asset_cleanup_pending',
    where: 'cleanup_pending_at IS NOT NULL',
  });
};

exports.down = function (pgm) {
  pgm.dropIndex('media_asset', 'cleanup_pending_at', {
    name: 'idx_media_asset_cleanup_pending',
  });
  pgm.dropColumn('media_asset', 'cleanup_pending_at');
};
