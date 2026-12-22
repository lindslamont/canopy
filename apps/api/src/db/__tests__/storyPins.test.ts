import { readFileSync } from 'fs';
import { resolve } from 'path';
import { readStories } from '../storyPins';

const source = readFileSync(
  resolve(__dirname, '../../../../../seed-pins/seed-pins.md'),
  'utf8'
);
const stories = readStories(source);

it('keeps all 13 stories and the intentional shared locations', () => {
  expect(stories).toHaveLength(13);
  expect(new Set(stories.map((s) => s.category)).size).toBe(11);
  const locations = stories.map((s) => [s.latitude, s.longitude].join(','));
  expect(new Set(locations).size).toBe(9);
  expect(
    locations.filter((site) => site === '-26.0253889,28.0581389')
  ).toHaveLength(3);
  expect(
    locations.filter((site) => site === '-26.0273611,28.0572778')
  ).toHaveLength(2);
  expect(locations[10]).toBe(locations[11]);
});
it('keeps captions, links, stanzas, table rows and the entire recipe within the text limit', () => {
  const text = stories.map((s) => s.contents.join('\n\n'));
  for (const { contents } of stories)
    for (const item of contents)
      expect(Array.from(item).length).toBeLessThanOrEqual(1000);
  expect(text.join('').match(/commons\.wikimedia\.org/g)).toHaveLength(4);
  expect(text[1]).toContain('the water knew the way.\n\nBeneath');
  expect(text[5]).toContain('https://open.spotify.com/');
  expect(text[10]).toContain('5. Once fermentation');
  expect(text[11]).toContain('Sweet thorn');
  expect(text.join('')).not.toMatch(/Suggested (media|audio) —/);
});
