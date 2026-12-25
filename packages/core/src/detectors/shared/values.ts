/** Contains both letters and digits, which an ordinary word or number doesn't. */
export function hasLettersAndDigits(value: string): boolean {
  return /[A-Za-z]/.test(value) && /\d/.test(value);
}

/** Long and mixed enough to be generated rather than chosen as a word. */
export function looksGenerated(value: string, minLength = 12): boolean {
  return value.length >= minLength && !/\s/.test(value) && hasLettersAndDigits(value);
}

/**
 * Code that refers to a value instead of containing one: `config.db.password`,
 * `getPassword()`, `argv[1]`, `hashedPassword`.
 */
export function isCodeReference(text: string): boolean {
  // `this.#request!.token`, and the `Type$1` a bundler writes for a renamed type.
  const value = text
    .replace(/\$\d+$/, '')
    .replace(/\.#/g, '.')
    .replace(/!(?=\.|$)/g, '');
  const call = /^([A-Za-z_$][\w$.]*)[([]/.exec(value);
  // `Hq7Kd0(x` is more likely a password than a call to something named Hq7Kd0,
  // unless the bracket is closed the way a call's would be.
  if (call !== null) return !/\d/.test(call[1] ?? '') || /[)\]]$/.test(value);

  const parts = value.split(/\?\.|\.|::|->/);
  if (parts.length > 1) return parts.every((p) => /^[A-Za-z_$]+\d{0,2}$/.test(p));

  return /^[A-Za-z_$]*[a-z][A-Z][A-Za-z_$]*$/.test(value);
}
