/** Never show a server filesystem path in the UI. */
export function sanitizeMessage(message: string): string {
  return message
    .replace(/(?:\/[\w. -]+)+\//g, '')
    .replace(/\/[\w.-]+(?=\s|$)/g, '')
    .replace(/[A-Za-z]:\\(?:[^\\\s]+\\)+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}
