import { handleUpload, type HandleUploadBody } from '@vercel/blob/client'
import { isAuthed, passcode } from './_lib/auth.js'
import { isMediaPath } from './_lib/library.js'

/** Issues short-lived tokens so the browser can upload screenshots and clips straight to Blob. */
export async function POST(request: Request) {
  if (!passcode()) return Response.json({ error: 'Sync is not set up on the server yet.' }, { status: 503 })
  if (!isAuthed(request)) return Response.json({ error: 'Sign in to sync.' }, { status: 401 })
  try {
    const body = (await request.json()) as HandleUploadBody
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!isMediaPath(pathname)) throw new Error('Invalid upload path')
        return {
          addRandomSuffix: true,
          allowedContentTypes: ['image/*', 'video/*'],
          maximumSizeInBytes: 500 * 1024 * 1024,
        }
      },
    })
    return Response.json(result)
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
