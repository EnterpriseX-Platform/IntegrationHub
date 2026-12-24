/**
 * Convert string to URL-friendly slug
 * "Demo" → "demo"
 * "My Project" → "my-project"
 * "Order-Sync" → "order-sync"
 */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')     // Remove special characters
    .replace(/\s+/g, '-')          // Replace spaces with -
    .replace(/-+/g, '-');          // Replace multiple - with single -
}
