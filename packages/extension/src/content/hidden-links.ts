/**
 * Addresses in the formatted version of a paste that the plain text doesn't
 * show.
 *
 * Copying from a web page or a document puts both on the clipboard, and a rich
 * editor uses the formatted one. A link that reads "dashboard" can carry a
 * token in its address, which a scan of the plain text never sees.
 *
 * DOMParser builds the document without running scripts or loading anything.
 */
export function hiddenLinks(html: string, visible: string): string[] {
  if (!/\b(?:href|src)\s*=/i.test(html)) return [];

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const links = new Set<string>();

  for (const element of doc.querySelectorAll('[href], [src]')) {
    const address = element.getAttribute('href') ?? element.getAttribute('src') ?? '';
    // An image pasted as data is its own content, not an address.
    if (address === '' || address.startsWith('data:') || visible.includes(address)) continue;
    links.add(address);
  }

  return [...links];
}
