/**
 * Seed categories and, in development only, public Johannesburg map fixtures.
 * Run via: npm run db:seed
 * Idempotent: uses INSERT ... ON CONFLICT DO NOTHING so re-runs are safe.
 */

import 'dotenv/config';
import { Pool } from 'pg';

const CATEGORIES = [
  {
    slug: 'images',
    name: 'Images',
    description: 'Photographs and visual artwork pinned to a location.',
    color: '#4F86C6',
    icon: 'image',
    sort_order: 1,
  },
  {
    slug: 'audio',
    name: 'Audio',
    description: 'Music, field recordings, podcasts, and other audio content.',
    color: '#9B59B6',
    icon: 'music',
    sort_order: 2,
  },
  {
    slug: 'video',
    name: 'Video',
    description: 'Short videos, clips, and time-lapses tied to a place.',
    color: '#E74C3C',
    icon: 'video',
    sort_order: 3,
  },
  {
    slug: 'text',
    name: 'Text',
    description: 'Notes, stories, reviews, and written observations.',
    color: '#27AE60',
    icon: 'file-text',
    sort_order: 4,
  },
  {
    slug: 'recipes',
    name: 'Recipes',
    description: 'Local dishes, regional specialties, and food discoveries.',
    color: '#E67E22',
    icon: 'utensils',
    sort_order: 5,
  },
];

// All five points share one cluster cell at zoom 11. Keep IDs stable across restarts.
async function seedMapPins(pool: Pool) {
  const { rowCount } = await pool.query(`
    WITH author AS (
      INSERT INTO user_profile (auth_subject, username, display_name)
      VALUES ('seed:canopy:joburg', 'canopy_joburg_demo', 'Johannesburg Demo')
      ON CONFLICT (auth_subject) DO NOTHING
      RETURNING id
    ), creator AS (
      SELECT id FROM author
      UNION ALL
      SELECT id FROM user_profile
      WHERE auth_subject = 'seed:canopy:joburg' AND deleted_at IS NULL
    ), samples (id, slug, title, lon, lat) AS (
      VALUES
        ('dbeb2100-7097-431e-8624-000000000001', 'text', 'City centre walk', 28.0473, -26.2041),
        ('dbeb2100-7097-431e-8624-000000000002', 'recipes', 'Chakalaka with pap', 28.0483, -26.2051),
        ('dbeb2100-7097-431e-8624-000000000003', 'text', 'Morning coffee stop', 28.0493, -26.2031),
        ('dbeb2100-7097-431e-8624-000000000004', 'recipes', 'Sunday potjiekos', 28.0463, -26.2021),
        ('dbeb2100-7097-431e-8624-000000000005', 'text', 'Afternoon skyline', 28.0453, -26.2061)
    ), added AS (
      INSERT INTO pin (id, creator_user_id, category_id, title, visibility, location)
      SELECT s.id::uuid, creator.id, c.id, s.title, 'PUBLIC',
             ST_SetSRID(ST_MakePoint(s.lon, s.lat), 4326)::geography
      FROM samples s
      JOIN content_category c ON c.slug = s.slug
      CROSS JOIN creator
      ON CONFLICT (id) DO NOTHING
      RETURNING id, title
    )
    INSERT INTO pin_content (pin_id, kind, text_body, sort_order)
    SELECT id, 'TEXT', title, 0 FROM added
  `);
  console.log(`   Added ${rowCount} Johannesburg demo pins.`);
}

async function seed() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('❌  DATABASE_URL environment variable is not set.');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: databaseUrl });

  try {
    console.log('🌱  Seeding content categories...');

    for (const category of CATEGORIES) {
      await pool.query(
        `
        INSERT INTO content_category (slug, name, description, color, icon, sort_order, is_active)
        VALUES ($1, $2, $3, $4, $5, $6, true)
        ON CONFLICT (slug) DO NOTHING
        `,
        [
          category.slug,
          category.name,
          category.description,
          category.color,
          category.icon,
          category.sort_order,
        ],
      );
      console.log(`   ✓  ${category.name} (${category.slug})`);
    }

    if (process.env.NODE_ENV === 'development') {
      await seedMapPins(pool);
    }

    console.log('✅  Seed complete.');
  } catch (err) {
    console.error('❌  Seed failed:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

seed();
