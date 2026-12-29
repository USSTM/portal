import type { APIRoute } from 'astro'

// The home Page is only ever served at `/`.
export const GET: APIRoute = ({ redirect }) => redirect('/', 301)
