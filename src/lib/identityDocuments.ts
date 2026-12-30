export const IDENTITY_BUCKET = 'identity-documents'
export const IDENTITY_MAX_BYTES = 10 * 1024 * 1024

export const IDENTITY_FILE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}

const FILE_NAME = /^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/

// The path comes back from the browser after upload, so it has to be proven
// to sit in this seller's own folder before the server reads it with the
// service role - otherwise one seller could submit another's document.
export function isOwnIdentityPath(path: unknown, sellerId: string): path is string {
  if (typeof path !== 'string') return false
  const [folder, file, ...rest] = path.split('/')
  return rest.length === 0 && folder === sellerId && FILE_NAME.test(file ?? '')
}
