/** Never show a server filesystem path or the internal engine name in the UI. */
export function sanitizeMessage(message: string): string {
  return message
    .replace(/(?:\/[\w. -]+)+\//g, '')
    .replace(/\/[\w.-]+(?=\s|$)/g, '')
    .replace(/[A-Za-z]:\\(?:[^\\\s]+\\)+/g, '')
    .replace(/\bDashCraft\b/g, 'PowerBIN')
    .replace(/\s{2,}/g, ' ')
    .trim()
}
