import { describe, expect, it } from 'vitest';
import { projects } from '../src/data/projects';
import { profile } from '../src/data/site';
import { skills } from '../src/data/skills';

const allText = JSON.stringify({ projects, profile, skills });

describe('content integrity', () => {
  it('has exactly one featured project', () => {
    expect(projects.filter((p) => p.featured)).toHaveLength(1);
  });

  it('uses unique slugs', () => {
    const slugs = projects.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('every project states what is shipped and its stack', () => {
    for (const p of projects) {
      expect(p.shipped.length, p.slug).toBeGreaterThan(0);
      expect(p.stack.length, p.slug).toBeGreaterThan(0);
      expect(p.summary.length, p.slug).toBeLessThan(260);
    }
  });

  it('only links over https', () => {
    const urls = [...allText.matchAll(/https?:\/\/[^"\s]+/g)].map((m) => m[0]);
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) expect(u, u).toMatch(/^https:\/\//);
  });

  it('ships no placeholders', () => {
    expect(allText).not.toMatch(/TODO|lorem|example\.com|xxx/i);
  });

  it('keeps optional contact fields valid when set', () => {
    if (profile.email) expect(profile.email).toMatch(/^[^@\s]+@[^@\s]+\.[^@\s]+$/);
    if (profile.linkedin) expect(profile.linkedin).toMatch(/^https:\/\/(www\.)?linkedin\.com\/in\/[\w-]+\/?$/);
    expect(profile.resumePath).toMatch(/^\/[\w.-]+\.pdf$/);
  });
});

import { experience } from '../src/data/experience';

describe('experience', () => {
  it('is newest first with valid date ranges', () => {
    for (const r of experience) {
      expect(r.start).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
      expect(r.end).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
      expect(r.start <= r.end, r.company).toBe(true);
    }
    const starts = experience.map((r) => r.start);
    expect([...starts].sort().reverse()).toEqual(starts);
  });
});
