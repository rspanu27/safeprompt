import { describe, expect, it } from 'vitest';
import { hiddenLinks } from './hidden-links';

describe('hiddenLinks', () => {
  it('lists link and image addresses the text does not show', () => {
    const html = '<p><a href="https://a.io/?t=1">here</a><img src="https://b.io/x.png?sig=2"></p>';
    expect(hiddenLinks(html, 'here')).toEqual(['https://a.io/?t=1', 'https://b.io/x.png?sig=2']);
  });

  it('leaves out addresses that are visible, repeated, empty or inline images', () => {
    const html =
      '<a href="https://a.io">https://a.io</a><a href="https://b.io">x</a><a href="https://b.io">y</a><a href="">z</a><img src="data:image/png;base64,AAAA">';
    expect(hiddenLinks(html, 'https://a.io x y z')).toEqual(['https://b.io']);
  });

  it('has nothing to say about formatting without links', () => {
    expect(hiddenLinks('<b>bold</b>', 'bold')).toEqual([]);
    expect(hiddenLinks('', '')).toEqual([]);
  });
});
