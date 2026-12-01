import { readPost, removePost, writePost } from '../../_lib/github.js'
import { assertAuthorized, errorResponse, json } from '../../_lib/respond.js'

export async function onRequestGet({ request, params, env }) {
  try {
    assertAuthorized(request, env)
    return json(200, { post: await readPost(env, params.slug) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPut({ request, params, env }) {
  try {
    assertAuthorized(request, env)
    const payload = await request.json()
    return json(200, { post: await writePost(env, payload, params.slug) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestDelete({ request, params, env }) {
  try {
    assertAuthorized(request, env)
    await removePost(env, params.slug)
    return json(200, { ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
