/**
 * A value shortened so its owner can recognise it and someone looking over
 * their shoulder can't read it.
 */
export function maskValue(value: string): string {
  const line = value.replace(/\s+/g, ' ').trim();
  if (line.length < 8) return '•'.repeat(line.length);

  const shown = line.length < 16 ? 2 : 4;
  return `${line.slice(0, shown)}${'•'.repeat(6)}${line.slice(-shown)}`;
}
