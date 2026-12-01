import { assertSlug } from '../../../shared/post-format.js'
import { listPosts, writePost } from '../../_lib/github.js'
import { assertAuthorized, errorResponse, json } from '../../_lib/respond.js'

export async function onRequestGet({ request, env }) {
  try {
    assertAuthorized(request, env)
    return json(200, { posts: await listPosts(env) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPost({ request, env }) {
  try {
    assertAuthorized(request, env)
    const payload = await request.json()
    assertSlug(payload.slug)
    return json(200, { post: await writePost(env, payload) })
  } catch (error) {
    return errorResponse(error)
  }
}
