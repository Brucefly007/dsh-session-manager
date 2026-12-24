/**
 * Host half of the session manager bundle.
 *
 * DSH's session persistence seam deliberately has no delete API. This bundle
 * owns one narrowly scoped authenticated route that removes the selected
 * session-owned log directory and then forgets the id in the core registries
 * (workspace accounting, archive/pin sets, projection cache, auto-resume, and
 * the live session catalog events).
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'

export const name = 'session-manager'
export const inject = [
  'connection',
  'sessions',
  'agents',
  'sessionPersistence',
  'workspaceRegistry',
  'storageDomain',
]

const DELETE_ROUTE = '/api/session-manager.delete'
const MAX_BATCH = 500
const MAX_ID_LENGTH = 512
const MAX_BODY_CHARS = 512 * 1024
const LOG_FILE_PATTERN = /^session(?:\.v\d+)?\.jsonl(?:\.zstd)?$/

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function errorResponse(status, error) {
  return jsonResponse(status, { ok: false, error })
}

function failed(sessionId, code) {
  return { sessionId, code }
}

function mark(code) {
  const error = new Error(`session-manager: ${code}`)
  error.code = code
  return error
}

/**
 * Register the authenticated POST route. Connection owns its lifetime through
 * the calling plugin fiber, so HMR, disabling, and uninstall withdraw it.
 */
export function apply(ctx) {
  const deleting = new Set()
  ctx.connection.fetch.register({
    path: DELETE_ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: request => handleDeleteRequest(ctx, request, deleting),
  })
}

/**
 * Handle one JSON batch. The response is always JSON and per-session failures
 * never discard the outcomes of other ids in the same request.
 */
export async function handleDeleteRequest(ctx, request, deleting = new Set()) {
  if (request.method !== 'POST') return errorResponse(405, 'method-not-allowed')
  const contentType = (request.headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase()
  if (contentType !== 'application/json') return errorResponse(415, 'unsupported-media-type')

  let text
  try {
    text = await request.text()
  } catch {
    return errorResponse(400, 'invalid-request')
  }
  if (text.length > MAX_BODY_CHARS) return errorResponse(413, 'payload-too-large')

  let body
  try {
    body = JSON.parse(text)
  } catch {
    return errorResponse(400, 'invalid-request')
  }
  if (!isRecord(body) || Reflect.ownKeys(body).length !== 1 || !Array.isArray(body.sessionIds)) {
    return errorResponse(400, 'invalid-request')
  }
  if (body.sessionIds.length === 0) return errorResponse(400, 'invalid-session-ids')
  if (body.sessionIds.length > MAX_BATCH) return errorResponse(400, 'too-many-sessions')

  const ids = []
  const seen = new Set()
  for (const candidate of body.sessionIds) {
    if (typeof candidate !== 'string' || candidate.length === 0 || candidate.length > MAX_ID_LENGTH
      || candidate.includes('\0')) {
      return errorResponse(400, 'invalid-session-ids')
    }
    if (!seen.has(candidate)) {
      seen.add(candidate)
      ids.push(candidate)
    }
  }

  const result = await deleteSessions(ctx, ids, deleting)
  return jsonResponse(200, { ok: true, ...result })
}

/**
 * Delete the requested sessions in order and collect stable per-id codes.
 * Exported for unit tests and future Host-side callers.
 */
export async function deleteSessions(ctx, ids, deleting = new Set()) {
  const deleted = []
  const failedItems = []
  const warnings = []
  for (const sessionId of ids) {
    const outcome = await deleteSession(ctx, sessionId, deleting)
    if (outcome.status === 'deleted') {
      deleted.push({ sessionId, warnings: outcome.warnings })
      for (const code of outcome.warnings) warnings.push({ sessionId, code })
    } else {
      failedItems.push(failed(sessionId, outcome.code))
    }
  }
  return { deleted, failed: failedItems, warnings }
}

async function deleteSession(ctx, sessionId, deleting) {
  if (deleting.has(sessionId)) return { status: 'failed', code: 'busy' }
  deleting.add(sessionId)
  try {
    // Distinguish a working session (must not be touched) from an idle live
    // session (still owned by this Host process and therefore unsafe to unlink).
    const initialUnavailable = await unavailableReason(ctx, sessionId)
    if (initialUnavailable !== undefined) return { status: 'failed', code: initialUnavailable }

    let snapshot
    try {
      snapshot = await ctx.sessionPersistence.stat(sessionId)
    } catch (error) {
      console.warn(`[session-manager] storage lookup failed for "${sessionId}": ${String(error)}`)
      return { status: 'failed', code: 'internal' }
    }
    if (snapshot === undefined) return { status: 'failed', code: 'not-found' }

    const location = snapshot.location
    if (!isRecord(location) || location.kind !== 'jsonl' || typeof location.path !== 'string') {
      return { status: 'failed', code: 'unsupported' }
    }

    let directory
    try {
      directory = await resolveSessionDirectory(location.path, sessionId)
    } catch (error) {
      if (error && error.code === 'ENOENT') return { status: 'failed', code: 'not-found' }
      if (error && error.code === 'DSM_UNSUPPORTED') return { status: 'failed', code: 'unsupported' }
      console.warn(`[session-manager] session path check failed for "${sessionId}": ${String(error)}`)
      return { status: 'failed', code: 'internal' }
    }

    // Acquire the backend's exclusive single-writer claim before the final
    // checks. From here a concurrent resume or external DSH process cannot
    // start writing this session until we close the handle after unlinking it.
    let lock
    try {
      lock = await ctx.sessionPersistence.open(sessionId, 'write')
    } catch (error) {
      const reason = await unavailableReason(ctx, sessionId)
      if (reason !== undefined) return { status: 'failed', code: reason }
      console.warn(`[session-manager] write claim unavailable for "${sessionId}": ${String(error)}`)
      return { status: 'failed', code: 'busy' }
    }

    let closeFailed = false
    try {
      // An Agent may have started using the session while the path was inspected;
      // under the claim it cannot start now, and this check catches one that
      // was already live when the claim was taken.
      const unavailable = await unavailableReason(ctx, sessionId)
      if (unavailable !== undefined) return { status: 'failed', code: unavailable }
      let latest
      try {
        latest = await ctx.sessionPersistence.stat(sessionId)
      } catch (error) {
        console.warn(`[session-manager] second storage lookup failed for "${sessionId}": ${String(error)}`)
        return { status: 'failed', code: 'internal' }
      }
      if (latest === undefined) return { status: 'failed', code: 'not-found' }
      if (latest.location?.kind !== 'jsonl' || latest.location?.path !== location.path) {
        return { status: 'failed', code: 'busy' }
      }

      try {
        await fs.rm(directory, { recursive: true, force: false, maxRetries: 5, retryDelay: 60 })
      } catch (error) {
        if (error && error.code === 'ENOENT') return { status: 'failed', code: 'not-found' }
        console.warn(`[session-manager] deleting session log failed for "${sessionId}": ${String(error)}`)
        return { status: 'failed', code: 'internal' }
      }
      try {
        await fs.access(directory)
        return { status: 'failed', code: 'busy' }
      } catch (error) {
        if (!error || error.code !== 'ENOENT') {
          console.warn(`[session-manager] deleting session log could not be verified for "${sessionId}": ${String(error)}`)
          return { status: 'failed', code: 'internal' }
        }
      }
    } finally {
      try {
        await lock.close()
      } catch (error) {
        closeFailed = true
        console.warn(`[session-manager] releasing write claim failed for "${sessionId}": ${String(error)}`)
      }
    }

    const warnings = await cleanupAfterDelete(ctx, sessionId)
    if (closeFailed) warnings.push('lock')
    try {
      ctx.emit('api-session/removed', sessionId)
    } catch (error) {
      console.warn(`[session-manager] removal notice failed for "${sessionId}": ${String(error)}`)
      warnings.push('notify')
    }
    return { status: 'deleted', warnings: [...new Set(warnings)] }
  } finally {
    deleting.delete(sessionId)
  }
}

/**
 * Why a session cannot be deleted right now, if it cannot:
 * - `active`: composed activity providers report work, or its Agent is running;
 * - `loaded`: idle Session/Agent instances still live in this Host process;
 * - `busy`: the activity question itself could not be answered safely.
 */
async function unavailableReason(ctx, sessionId) {
  const agent = ctx.agents.get(sessionId)
  const session = ctx.sessions.get(sessionId)
  if (agent?.status === 'running') return 'active'
  try {
    const activity = await ctx.waterfall(
      'workspace/session-activity',
      { sessionId },
      () => Promise.resolve([]),
    )
    if (Array.isArray(activity) ? activity.length > 0 : activity !== undefined) return 'active'
  } catch (error) {
    // Failing closed is deliberate: deleting without a complete activity answer
    // could remove a session that is still working.
    console.warn(`[session-manager] activity lookup failed for "${sessionId}": ${String(error)}`)
    return 'busy'
  }
  if (agent !== undefined || session !== undefined) return 'loaded'
  return undefined
}

/**
 * Validate the persistence-provided log artifact and return its real
 * session-owned directory. Only modern per-session JSONL directories qualify;
 * arbitrary paths, symlinked session directories, and flat legacy files do not.
 */
async function resolveSessionDirectory(logPath, sessionId) {
  const logFile = path.resolve(logPath)
  const directory = path.dirname(logFile)
  if (!LOG_FILE_PATTERN.test(path.basename(logFile))) throw mark('DSM_UNSUPPORTED')
  if (directory === path.dirname(directory) || directory === path.parse(directory).root) throw mark('DSM_UNSUPPORTED')
  if (path.basename(directory) !== encodeSessionSegment(sessionId)) throw mark('DSM_UNSUPPORTED')
  const projectName = path.basename(path.dirname(directory))
  if (projectName !== '_no-cwd' && !(projectName.startsWith('--') && projectName.endsWith('--'))) {
    throw mark('DSM_UNSUPPORTED')
  }

  const dirStat = await fs.lstat(directory)
  if (!dirStat.isDirectory() || dirStat.isSymbolicLink()) throw mark('DSM_UNSUPPORTED')
  const fileStat = await fs.lstat(logFile)
  if (!fileStat.isFile()) throw mark('DSM_UNSUPPORTED')

  const realDirectory = await fs.realpath(directory)
  const realLogFile = await fs.realpath(logFile)
  if (path.dirname(realLogFile) !== realDirectory) throw mark('DSM_UNSUPPORTED')
  return realDirectory
}

/** Mirror the JSONL backend's injective directory-segment encoding. */
function encodeSessionSegment(raw) {
  if (raw.length === 0) throw mark('DSM_UNSUPPORTED')
  if (raw === '.') return '~002E'
  if (raw === '..') return '~002E~002E'
  let out = ''
  for (let index = 0; index < raw.length; index += 1) {
    const code = raw.charCodeAt(index)
    const character = String.fromCharCode(code)
    if (character !== '~' && /^[A-Za-z0-9._-]$/.test(character)) out += character
    else out += `~${code.toString(16).toUpperCase().padStart(4, '0')}`
  }
  return out
}

/**
 * Best-effort cleanup of the core durable state that refers to a deleted id.
 * The log itself is already gone; failures here become warnings instead of
 * turning a completed deletion into a retry that can only return not-found.
 */
async function cleanupAfterDelete(ctx, sessionId) {
  const warnings = []
  const attempt = async (code, operation) => {
    try {
      await operation()
    } catch (error) {
      console.warn(`[session-manager] cleanup "${code}" failed for "${sessionId}": ${String(error)}`)
      warnings.push(code)
    }
  }

  const registry = ctx.get('workspaceRegistry')
  if (registry !== undefined) {
    await attempt('archive', () => registry.unarchiveSession(sessionId))
    await attempt('pin', () => registry.unpinSession(sessionId))
    let workspaces = []
    try {
      workspaces = registry.list()
    } catch (error) {
      console.warn(`[session-manager] workspace list failed for "${sessionId}": ${String(error)}`)
      warnings.push('workspace')
    }
    for (const workspace of workspaces) {
      await attempt('workspace', () => workspace.detachSession(sessionId))
    }
  }

  await attempt('projection-cache', async () => {
    const domain = ctx.storageDomain.get('session_projcache')
    if (domain !== undefined) await domain.table('sessions').delete(sessionId)
  })

  const autoResume = ctx.get('sessionAutoResume')
  if (autoResume !== undefined && typeof autoResume.decide === 'function') {
    await attempt('auto-resume', async () => {
      await autoResume.decide({ resume: [], dismiss: [sessionId] })
    })
  }
  await attempt('auto-resume-marker', async () => {
    const domain = ctx.storageDomain.get('session_auto_resume')
    if (domain !== undefined) await domain.table('running').delete(sessionId)
  })

  return [...new Set(warnings)]
}
