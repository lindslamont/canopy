/**
 * Database seed script — populates initial content categories.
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

    console.log('✅  Seed complete.');
  } catch (err) {
    console.error('❌  Seed failed:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

seed();
