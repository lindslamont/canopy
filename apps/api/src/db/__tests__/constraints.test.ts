/**
 * Property-based tests for database constraints
 *
 * These tests validate the constraint logic defined in the database migrations:
 * - pin_content kind/media constraints (migration 007)
 * - user_profile bio length constraint (migration 002)
 *
 * Tests mirror what PostgreSQL CHECK constraints enforce so constraint violations
 * can be caught at the application layer before hitting the database.
 *
 * Feature: geo-content-platform, Property 1: pin_content kind/media constraints
 * Feature: geo-content-platform, Property 2: bio length constraint
 *
 * Requirements: 9.5
 */

import * as fc from 'fast-check';

// ---------------------------------------------------------------------------
// Constraint logic extracted from migrations — mirrors what PostgreSQL enforces
// ---------------------------------------------------------------------------

type PinContentKind = 'IMAGE' | 'AUDIO' | 'VIDEO' | 'TEXT';

interface PinContentRow {
  kind: string;
  text_body: string | null;
  media_asset_id: string | null;
}

/**
 * Validates all CHECK constraints on the pin_content table (migration 007).
 * Returns a list of constraint violations, empty when the row is valid.
 */
function validatePinContent(row: PinContentRow): string[] {
  const errors: string[] = [];
  const validKinds: PinContentKind[] = ['IMAGE', 'AUDIO', 'VIDEO', 'TEXT'];

  // pin_content_kind_check
  if (!validKinds.includes(row.kind as PinContentKind)) {
    errors.push('pin_content_kind_check');
  }

  // pin_content_text_requires_body: kind <> 'TEXT' or (text_body is not null and media_asset_id is null)
  if (row.kind === 'TEXT') {
    if (row.text_body === null || row.media_asset_id !== null) {
      errors.push('pin_content_text_requires_body');
    }
  }

  // pin_content_media_requires_asset: kind not in ('IMAGE','AUDIO','VIDEO') or media_asset_id is not null
  if (['IMAGE', 'AUDIO', 'VIDEO'].includes(row.kind) && row.media_asset_id === null) {
    errors.push('pin_content_media_requires_asset');
  }

  // pin_content_text_body_length: text_body is null or length(text_body) <= 1000
  if (row.text_body !== null && row.text_body.length > 1000) {
    errors.push('pin_content_text_body_length');
  }

  return errors;
}

/**
 * Validates the bio CHECK constraint on the user_profile table (migration 002).
 * Returns true when the bio would pass: bio is null or length(bio) <= 500
 */
function validateBio(bio: string | null): boolean {
  return bio === null || bio.length <= 500;
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const mediaAssetIdArb = fc.uuid();
const textBodyArb = fc.string({ minLength: 1, maxLength: 1000 });
const oversizedTextBodyArb = fc.string({ minLength: 1001, maxLength: 2000 });
const validBioArb = fc.string({ maxLength: 500 });
const oversizedBioArb = fc.string({ minLength: 501, maxLength: 1000 });

// ---------------------------------------------------------------------------
// Property 1 — pin_content kind/media constraints
// Validates: Requirements 9.5
// ---------------------------------------------------------------------------

describe('Property 1: pin_content TEXT kind requires text_body and no media_asset_id', () => {
  /**
   * For any TEXT pin_content row with a non-null text_body (≤1000 chars) and
   * null media_asset_id, the constraint must pass.
   * Feature: geo-content-platform, Property 1: TEXT kind requires body, no asset
   */
  test('valid TEXT rows always satisfy constraints', () => {
    fc.assert(
      fc.property(textBodyArb, (textBody) => {
        const row: PinContentRow = {
          kind: 'TEXT',
          text_body: textBody,
          media_asset_id: null,
        };
        const errors = validatePinContent(row);
        expect(errors).toHaveLength(0);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * For any TEXT row where text_body is null, the constraint must fire.
   */
  test('TEXT row with null text_body always violates pin_content_text_requires_body', () => {
    fc.assert(
      fc.property(fc.constant(null), (textBody) => {
        const row: PinContentRow = { kind: 'TEXT', text_body: textBody, media_asset_id: null };
        const errors = validatePinContent(row);
        expect(errors).toContain('pin_content_text_requires_body');
      }),
      { numRuns: 10 },
    );
  });

  /**
   * For any TEXT row where media_asset_id is set, the constraint must fire.
   */
  test('TEXT row with non-null media_asset_id always violates pin_content_text_requires_body', () => {
    fc.assert(
      fc.property(textBodyArb, mediaAssetIdArb, (textBody, assetId) => {
        const row: PinContentRow = { kind: 'TEXT', text_body: textBody, media_asset_id: assetId as string };
        const errors = validatePinContent(row);
        expect(errors).toContain('pin_content_text_requires_body');
      }),
      { numRuns: 200 },
    );
  });
});

describe('Property 1: pin_content media kinds require media_asset_id', () => {
  const mediaKindArb = fc.constantFrom<PinContentKind>('IMAGE', 'AUDIO', 'VIDEO');

  /**
   * For any IMAGE/AUDIO/VIDEO row with a media_asset_id, the constraint must pass.
   */
  test('valid media rows always satisfy constraints', () => {
    fc.assert(
      fc.property(mediaKindArb, mediaAssetIdArb, (kind, assetId) => {
        const row: PinContentRow = { kind, text_body: null, media_asset_id: assetId as string };
        const errors = validatePinContent(row);
        expect(errors).toHaveLength(0);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * For any IMAGE/AUDIO/VIDEO row with null media_asset_id, the constraint must fire.
   */
  test('media row with null media_asset_id always violates pin_content_media_requires_asset', () => {
    fc.assert(
      fc.property(mediaKindArb, (kind) => {
        const row: PinContentRow = { kind, text_body: null, media_asset_id: null };
        const errors = validatePinContent(row);
        expect(errors).toContain('pin_content_media_requires_asset');
      }),
      { numRuns: 200 },
    );
  });
});

describe('Property 1: pin_content kind must be a valid enum value', () => {
  /**
   * For any string that is not IMAGE/AUDIO/VIDEO/TEXT, the kind check must fire.
   */
  test('invalid kind values always violate pin_content_kind_check', () => {
    const invalidKindArb = fc.string({ minLength: 1 }).filter(
      (s) => !['IMAGE', 'AUDIO', 'VIDEO', 'TEXT'].includes(s),
    );
    fc.assert(
      fc.property(invalidKindArb, (kind) => {
        const row: PinContentRow = { kind, text_body: 'body', media_asset_id: null };
        const errors = validatePinContent(row);
        expect(errors).toContain('pin_content_kind_check');
      }),
      { numRuns: 200 },
    );
  });
});

describe('Property 1: pin_content text_body length limit is 1000 characters', () => {
  /**
   * For any TEXT row where text_body exceeds 1000 chars, the length constraint fires.
   * Edge case: exactly at boundary (1001 chars) must also fail.
   */
  test('text_body exceeding 1000 chars always violates pin_content_text_body_length', () => {
    fc.assert(
      fc.property(oversizedTextBodyArb, (textBody) => {
        const row: PinContentRow = { kind: 'TEXT', text_body: textBody, media_asset_id: null };
        const errors = validatePinContent(row);
        expect(errors).toContain('pin_content_text_body_length');
      }),
      { numRuns: 200 },
    );
  });

  test('text_body of exactly 1000 chars satisfies length constraint', () => {
    const row: PinContentRow = { kind: 'TEXT', text_body: 'a'.repeat(1000), media_asset_id: null };
    expect(validatePinContent(row)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Property 2 — bio length constraint
// Validates: Requirements 9.5, 14.3
// Feature: geo-content-platform, Property 2: bio is null or length <= 500
// ---------------------------------------------------------------------------

describe('Property 2: user_profile bio length constraint (≤500 chars)', () => {
  /**
   * For any bio string up to 500 characters, the constraint must pass.
   */
  test('bio within 500 chars always satisfies the constraint', () => {
    fc.assert(
      fc.property(validBioArb, (bio) => {
        expect(validateBio(bio)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * A null bio is always valid (the column is optional).
   */
  test('null bio always satisfies the constraint', () => {
    expect(validateBio(null)).toBe(true);
  });

  /**
   * For any bio exceeding 500 characters, the constraint must fire.
   * Edge case: exactly 501 chars must also fail.
   */
  test('bio exceeding 500 chars always violates the constraint', () => {
    fc.assert(
      fc.property(oversizedBioArb, (bio) => {
        expect(validateBio(bio)).toBe(false);
      }),
      { numRuns: 200 },
    );
  });

  test('bio of exactly 500 chars satisfies the constraint', () => {
    expect(validateBio('a'.repeat(500))).toBe(true);
  });

  test('bio of exactly 501 chars violates the constraint (edge case)', () => {
    expect(validateBio('a'.repeat(501))).toBe(false);
  });
});
