import { storeStoryPhotos } from './storyPhotos';
import type { Pool } from 'pg';

interface StoryPhoto {
  file: string;
  caption: string;
}

// Named landmarks are reference points, not verified sightings or trail access.
// The tree and confluence use the author's exact coordinates.
const gum = [-26.0253889, 28.0581389];
const confluence = [-26.0273611, 28.0572778];
const hub = [-26.0264588, 28.0605858]; // Airdlin Road, street-level match
const sites: Record<string, [number[], string]> = {
  '01': [[-26.1885594, 28.0430197], '#995874'],
  '02': [[-26.1276124, 28.0167029], '#67559D'],
  '03': [[-26.1249946, 28.0090435], '#467839'],
  '04': [gum, '#906539'],
  '05': [[-26.13892, 28.00975], '#347EA9'], // Tana Road East trailhead
  '06': [[-26.176091, 27.983307], '#AB4F75'],
  '07': [gum, '#168478'],
  '08': [[-26.1524, 28.0035], '#B46139'],
  '09': [confluence, '#67559D'],
  '10': [confluence, '#835895'],
  '11': [hub, '#C17719'],
  '12': [hub, '#AF721B'],
  '13': [gum, '#347EA9'],
};

// Preserve links, stanza breaks, attribution and invitations. Tables become
// labelled rows so they fit narrow screens without horizontal scrolling.
function blocks(body: string) {
  const paragraphs = body
    .trim()
    .split(/\n\n+/)
    .flatMap((part) => {
      if (
        part.startsWith('**Suggested media**') ||
        part.startsWith('**Suggested audio**')
      )
        return [];
      if (part.startsWith('|')) {
        const [headers, , ...rows] = part.split('\n').map((line) =>
          line
            .split('|')
            .slice(1, -1)
            .map((cell) => cell.trim())
        );
        return rows.map((row) =>
          row.map((cell, i) => headers[i] + ' — ' + cell).join('\n')
        );
      }
      return [part];
    });
  const chunks: string[] = [];
  for (const paragraph of paragraphs) {
    const cleaned = paragraph
      .replace(/^> ?/gm, '')
      .replace(/^### /gm, '')
      .replace(/ +$/gm, '')
      .replace(/[*`]/g, '')
      .trim();
    if (!cleaned) continue;
    const last = chunks.length - 1;
    const combined = last < 0 ? cleaned : chunks[last] + '\n\n' + cleaned;
    if (last >= 0 && Array.from(combined).length <= 1000)
      chunks[last] = combined;
    else {
      if (Array.from(cleaned).length > 1000)
        throw new Error('Split long story paragraph before seeding');
      chunks.push(cleaned);
    }
  }
  return chunks;
}

export function readStories(markdown: string) {
  const source = markdown.replace(/\r\n/g, '\n');
  const categories = new Map(
    Array.from(
      source.matchAll(/^\| (\d\d) [^|]+\|[^|]+\| ([^|]+) \|/gm),
      (m) => [m[1], m[2].trim()] as const
    )
  );
  const stories = source.split(/^## /m).flatMap((section) => {
    const match = /^(\d\d) — (.+)\n/.exec(section);
    if (!match) return [];
    const [heading, number, title] = match;
    const category = categories.get(number);
    if (!sites[number] || !category)
      throw new Error('Missing site or category for ' + title);
    const [[latitude, longitude], color] = sites[number];
    const body = section.slice(heading.length);
    const matchPhoto =
      /^\*\*Sample photo\*\* .+? \[([^\]]+)\]\((https:\/\/commons\.wikimedia\.org\/wiki\/File:([A-Za-z0-9_,.-]+\.jpg))\) (.+)$/m.exec(
        body
      );
    const localPhotos: StoryPhoto[] = [];
    const bodyWithoutLocalPhotos = body.replace(
      /^!\[([^\]\n]+)\]\((?:<([A-Za-z0-9_. ()-]+\.jpe?g)>|([A-Za-z0-9_.-]+\.jpe?g))\)$/gm,
      (_, caption: string, enclosedFile?: string, plainFile?: string) => {
        const file = enclosedFile ?? plainFile;
        if (file) localPhotos.push({ file, caption });
        return '';
      }
    );
    const originalText = blocks(bodyWithoutLocalPhotos);
    const photos = matchPhoto
      ? [
          {
            file: matchPhoto[3],
            caption:
              matchPhoto[1] +
              '\n[Photo](' +
              matchPhoto[2] +
              ') ' +
              matchPhoto[4],
          },
          ...localPhotos,
        ]
      : localPhotos;
    const contents = matchPhoto
      ? blocks(bodyWithoutLocalPhotos.replace(matchPhoto[0], ''))
      : originalText;
    if (!contents.length) throw new Error('Empty story ' + title);
    return [
      {
        id: '97846525-d524-49d2-9f33-8409500310' + number,
        number,
        title,
        category,
        slug: category.toLowerCase().replace(/ /g, '-'),
        color,
        latitude,
        longitude,
        photos,
        originalText,
        contents,
      },
    ];
  });
  if (stories.length !== 13 || new Set(stories.map((s) => s.id)).size !== 13)
    throw new Error('Expected 13 distinct Johannesburg stories');
  return stories;
}

export async function seedStories(pool: Pool, markdown: string) {
  const stories = readStories(markdown);
  const photos = await storeStoryPhotos(
    stories.flatMap((story) => story.photos.map(({ file }) => file))
  );
  const client = await pool.connect();
  let added = 0;
  try {
    await client.query('BEGIN');
    const author = await client.query(
      'INSERT INTO user_profile (auth_subject, username, display_name, bio) VALUES ($1,$2,$3,$4) ON CONFLICT (auth_subject) DO NOTHING RETURNING id',
      [
        'seed:canopy:stories',
        'canopy_stories',
        'Stories of Johannesburg',
        'A place is rich with its stories. Discover the stories beneath your feet.',
      ]
    );
    const creator =
      author.rows[0] ??
      (
        await client.query(
          'SELECT id FROM user_profile WHERE auth_subject=$1 AND deleted_at IS NULL',
          ['seed:canopy:stories']
        )
      ).rows[0];
    if (!creator) throw new Error('Missing Canopy stories profile');
    for (const story of stories) {
      await client.query(
        'INSERT INTO content_category(slug,name,color,sort_order,is_active) VALUES ($1,$2,$3,$4,true) ON CONFLICT (slug) DO NOTHING',
        [story.slug, story.category, story.color, 10 + Number(story.number)]
      );
      const inserted = await client.query(
        "INSERT INTO pin(id,creator_user_id,category_id,title,visibility,location) SELECT $1,$2,id,$3,'PUBLIC',ST_SetSRID(ST_Point($4,$5),4326)::geography FROM content_category WHERE slug=$6 ON CONFLICT (id) DO NOTHING RETURNING id",
        [
          story.id,
          creator.id,
          story.title,
          story.longitude,
          story.latitude,
          story.slug,
        ]
      );
      if (!inserted.rowCount && !story.photos.length) continue;
      if (!inserted.rowCount) {
        // Upgrade only the original text-only fixtures. Preserve customized pins.
        const current = await client.query(
          'SELECT c.text_body FROM pin p JOIN pin_content c ON c.pin_id=p.id WHERE p.id=$1 AND p.creator_user_id=$2 AND p.deleted_at IS NULL ORDER BY c.sort_order FOR UPDATE',
          [story.id, creator.id]
        );
        const original = story.originalText;
        if (
          current.rows.length !== original.length ||
          current.rows.some((row, i) => row.text_body !== original[i])
        )
          continue;
        await client.query(
          "DELETE FROM pin_content WHERE pin_id=$1 AND kind='TEXT'",
          [story.id]
        );
        await client.query('UPDATE pin SET updated_at=now() WHERE id=$1', [
          story.id,
        ]);
      }
      for (const [position, { file, caption }] of story.photos.entries()) {
        const photo = photos.get(file)!;
        const asset = await client.query(
          `INSERT INTO media_asset(owner_user_id,kind,status,bucket,object_key,thumbnail_object_key,content_type,byte_size,checksum_sha256)
          VALUES ($1,'IMAGE','READY',$2,$3,$4,'image/jpeg',$5,$6)
          ON CONFLICT (bucket,object_key) DO UPDATE SET thumbnail_object_key=EXCLUDED.thumbnail_object_key
          WHERE media_asset.owner_user_id=EXCLUDED.owner_user_id RETURNING id`,
          [
            creator.id,
            photo.bucket,
            photo.key,
            photo.thumbnail,
            photo.bytes,
            photo.checksum,
          ]
        );
        await client.query(
          "INSERT INTO pin_content(pin_id,kind,media_asset_id,caption,sort_order) VALUES($1,'IMAGE',$2,$3,$4)",
          [story.id, asset.rows[0].id, caption, position]
        );
      }
      await client.query(
        "INSERT INTO pin_content(pin_id,kind,text_body,sort_order) SELECT $1,'TEXT',body,n-1+$3::int FROM unnest($2::text[]) WITH ORDINALITY AS items(body,n)",
        [story.id, story.contents, story.photos.length]
      );
      if (inserted.rowCount) added++;
    }
    await client.query('COMMIT');
    return added;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
