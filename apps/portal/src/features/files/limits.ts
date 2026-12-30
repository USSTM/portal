// Shared by the upload handler and the browser, so keep it free of imports.

export const UPLOAD_PATH = '/api/uploads'
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024
/** Stays under the proxy's 32 MB limit on the upload route. */
export const PDF_MAX_BYTES = 30 * 1024 * 1024
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp'
