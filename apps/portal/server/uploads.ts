import { handleUpload } from '../src/features/files/upload.js'

// Nitro passes its event; `req` is the web Request with the body stream.
export default function uploads(event: { req: Request }) {
  return handleUpload(event.req)
}
