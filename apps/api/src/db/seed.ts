/**
 * Seed categories and, in development only, public Johannesburg map fixtures.
 * Run via: npm run db:seed
 * Idempotent: uses INSERT ... ON CONFLICT DO NOTHING so re-runs are safe.
 */

import 'dotenv/config';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { seedStories } from './storyPins';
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
      INSERT INTO user_profile (auth_subject, username, display_name, bio)
      VALUES ('seed:canopy:joburg', 'canopy_joburg_demo', 'Johannesburg Demo',
              'Walking through central Joburg and collecting family recipes along the way.')
      ON CONFLICT (auth_subject) DO UPDATE SET bio = EXCLUDED.bio
      WHERE user_profile.bio IS NULL AND user_profile.deleted_at IS NULL
      RETURNING id
    ), creator AS (
      SELECT id FROM author
      UNION
      SELECT id FROM user_profile
      WHERE auth_subject = 'seed:canopy:joburg' AND deleted_at IS NULL
    ), samples (id, slug, title, lon, lat, body) AS (
      VALUES
        ('dbeb2100-7097-431e-8624-000000000001', 'text', 'City centre walk', 28.0473, -26.2041,
          'I started on Commissioner Street just as the shops were opening. Look up above the signs for the old stone facades and tall arched windows.'),
        ('dbeb2100-7097-431e-8624-000000000002', 'recipes', 'Chakalaka with pap', 28.0483, -26.2051,
          'Soften a chopped onion and a green pepper in a little oil. Stir in curry powder, two grated carrots and chopped tomatoes. Simmer until thick, then fold in a tin of baked beans. Serve with warm pap.'),
        ('dbeb2100-7097-431e-8624-000000000003', 'text', 'Morning coffee stop', 28.0493, -26.2031,
          'The first cup is best by the window. I like to sit here for ten minutes and watch the morning rush along Pritchard Street.'),
        ('dbeb2100-7097-431e-8624-000000000004', 'recipes', 'Sunday potjiekos', 28.0463, -26.2021,
          'Brown the beef with onions in a cast-iron pot. Add stock, then layer potatoes, carrots and cabbage on top. Cover and cook slowly over the coals until tender.'),
        ('dbeb2100-7097-431e-8624-000000000005', 'text', 'Afternoon skyline', 28.0453, -26.2061,
          'Just before sunset, the upper windows turn gold while the streets below are already in shadow. My favourite time to photograph the skyline.')
    ), added AS (
      INSERT INTO pin (id, creator_user_id, category_id, title, visibility, location)
      SELECT s.id::uuid, creator.id, c.id, s.title, 'PUBLIC',
             ST_SetSRID(ST_MakePoint(s.lon, s.lat), 4326)::geography
      FROM samples s
      JOIN content_category c ON c.slug = s.slug
      CROSS JOIN creator
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    ), refreshed AS (
      UPDATE pin_content pc SET text_body = s.body
      FROM samples s JOIN pin p ON p.id = s.id::uuid
      JOIN creator ON creator.id = p.creator_user_id
      WHERE pc.pin_id = p.id AND p.deleted_at IS NULL AND p.title = s.title
        AND pc.kind = 'TEXT' AND pc.sort_order = 0 AND pc.text_body = s.title
    )
    INSERT INTO pin_content (pin_id, kind, text_body, sort_order)
    SELECT added.id, 'TEXT', s.body, 0 FROM added JOIN samples s ON added.id = s.id::uuid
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
      const stories = readFileSync(resolve(__dirname, '../../../../seed-pins/seed-pins.md'), 'utf8');
      const added = await seedStories(pool, stories);
      console.log(`   Added ${added} Johannesburg stories.`);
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
