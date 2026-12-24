/** Pure helpers for the CSS font stacks written into inline spans. */

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

/** Case, quote and spacing insensitive form used to compare font stacks. */
export function normalizeFontStack(stack: string): string {
  return decodeEntities(stack)
    .split(',')
    .map(part => part.trim().replace(/^['"]+|['"]+$/g, '').replace(/\s+/g, ' ').toLowerCase())
    .filter(Boolean)
    .join(', ');
}

/** The first family in a stack, without quotes. */
export function firstFontFamily(stack: string): string {
  const first = decodeEntities(stack).split(',')[0] ?? '';
  return first.trim().replace(/^['"]+|['"]+$/g, '').trim().replace(/\s+/g, ' ');
}

/** A readable label for a stack that is not in the catalogue. */
export function fontStackLabel(stack: string): string {
  return firstFontFamily(stack) || stack.trim();
}

/** A family name that can be written into a span without breaking its CSS. */
export function isSafeFontFamily(name: string): boolean {
  return name.trim() !== '' && !/['";\\<>\r\n]/.test(name);
}

/** A whole stack that can be stored in settings and written into a span. */
export function isSafeFontStack(stack: string): boolean {
  return stack.trim() !== '' && !/[;\\<>\r\n]/.test(stack);
}

/** Quote a validated family name for a CSS stack. */
export function quoteFontFamily(name: string): string {
  return `'${name.trim()}'`;
}

export function isGenericFontFamily(name: string): boolean {
  return /^(?:serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|emoji|math|fangsong)$/i
    .test(name.trim());
}
