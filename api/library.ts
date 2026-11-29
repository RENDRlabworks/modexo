import { blobStore } from './_lib/blobStore.js'
import { handleLibrary } from './_lib/library.js'

export const GET = (req: Request) => handleLibrary(req, blobStore)
export const POST = (req: Request) => handleLibrary(req, blobStore)
