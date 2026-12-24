import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { deleteSessions, handleDeleteRequest } from '../index.js'

function encodeSegment(raw) {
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

function request(body, options = {}) {
  const method = options.method ?? 'POST'
  const headers = options.headers ?? { 'content-type': 'application/json' }
  const payload = options.raw !== undefined ? options.raw : JSON.stringify(body)
  return new Request('http://localhost/api/session-manager.delete', {
    method,
    headers,
    ...(method === 'GET' ? {} : { body: payload }),
  })
}

async function createHarness(t, specs = [], config = {}) {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsm-test-'))
  t.after(async () => { await fs.rm(tempRoot, { recursive: true, force: true }) })
  const projectRoot = path.join(tempRoot, 'sessions', '--project--')
  const calls = {
    stat: [], activity: [], archive: [], pin: [], detach: [], cache: [],
    autoDecide: [], autoMarker: [], events: [], lock: [], lockClose: [],
  }
  const records = new Map()
  for (const spec of specs) {
    const id = spec.id
    const dir = spec.dir ?? path.join(projectRoot, encodeSegment(id))
    const logPath = spec.logPath ?? path.join(dir, 'session.v4.jsonl.zstd')
    if (spec.createFile !== false) {
      await fs.mkdir(path.dirname(logPath), { recursive: true })
      await fs.writeFile(logPath, spec.content ?? 'fake-session-log')
    }
    const record = {
      id, dir, logPath, live: false, agent: false, activity: [],
      location: { kind: 'jsonl', path: logPath },
      ...spec,
    }
    if (spec.location === null) record.location = undefined
    else if (spec.location !== undefined) record.location = spec.location
    records.set(id, record)
  }

  const workspaces = (config.workspaces ?? [
    { id: 'ws-1', title: 'Project', sessionIds: specs.map(spec => spec.id) },
    { id: 'ws-2', title: 'Other', sessionIds: [] },
  ]).map(workspace => ({
    ...workspace,
    sessionIds: [...workspace.sessionIds],
    async detachSession(id) {
      calls.detach.push({ workspace: workspace.id, id })
      if (config.failDetach && config.failDetach(id, workspace.id)) throw new Error('detach failed')
      this.sessionIds = this.sessionIds.filter(candidate => candidate !== id)
    },
  }))
  const registry = {
    list: () => workspaces,
    async unarchiveSession(id) {
      calls.archive.push(id)
      if (config.failArchive) throw new Error('archive cleanup failed')
    },
    async unpinSession(id) {
      calls.pin.push(id)
      if (config.failPin) throw new Error('pin cleanup failed')
    },
  }
  const autoResume = {
    async decide(decision) {
      calls.autoDecide.push(decision)
      if (config.failAutoDecide) throw new Error('auto-resume decide failed')
    },
  }
  const domains = new Map([
    ['session_projcache', {
      table(name) {
        assert.equal(name, 'sessions')
        return {
          async delete(id) {
            calls.cache.push(id)
            if (config.failCache) throw new Error('cache cleanup failed')
            return true
          },
        }
      },
    }],
    ['session_auto_resume', {
      table(name) {
        assert.equal(name, 'running')
        return {
          async delete(id) {
            calls.autoMarker.push(id)
            if (config.failAutoMarker) throw new Error('auto-resume marker cleanup failed')
            return true
          },
        }
      },
    }],
  ])
  const ctx = {
    sessionPersistence: {
      async stat(id) {
        calls.stat.push(id)
        const record = records.get(id)
        if (record === undefined || record.missing === true) return undefined
        if (record.statError) throw new Error('storage unavailable')
        return { header: { id }, location: record.location }
      },
      async open(id, access) {
        calls.lock.push({ id, access })
        if (config.lockFailure) {
          const error = new Error('session already owned')
          error.name = 'SessionAlreadyOwnedError'
          throw error
        }
        return { async close() { calls.lockClose.push(id) } }
      },
    },
    sessions: { get: id => (records.get(id)?.live ? { id } : undefined) },
    agents: { get: id => (records.get(id)?.agent ? { id } : undefined) },
    async waterfall(event, payload, next) {
      assert.equal(event, 'workspace/session-activity')
      calls.activity.push(payload.sessionId)
      const record = records.get(payload.sessionId)
      if (record?.activityError) throw new Error('activity provider failed')
      return record?.activity ?? []
    },
    get(name) {
      if (name === 'workspaceRegistry') return registry
      if (name === 'sessionAutoResume') return autoResume
      return undefined
    },
    workspaceRegistry: registry,
    storageDomain: { get: name => domains.get(name) },
    emit(...args) { calls.events.push(args) },
  }
  return { tempRoot, projectRoot, calls, records, ctx, workspaces }
}

test('deletes an idle session and clears its core references', async t => {
  const harness = await createHarness(t, [{ id: 'session-a', archived: true, pinned: true }])
  const response = await handleDeleteRequest(harness.ctx, request({ sessionIds: ['session-a'] }))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.deepEqual(body, {
    ok: true,
    deleted: [{ sessionId: 'session-a', warnings: [] }],
    failed: [],
    warnings: [],
  })
  await assert.rejects(fs.access(harness.records.get('session-a').dir), error => error.code === 'ENOENT')
  assert.deepEqual(harness.calls.archive, ['session-a'])
  assert.deepEqual(harness.calls.pin, ['session-a'])
  assert.equal(harness.workspaces[0].sessionIds.includes('session-a'), false)
  assert.deepEqual(harness.calls.cache, ['session-a'])
  assert.deepEqual(harness.calls.autoDecide, [{ resume: [], dismiss: ['session-a'] }])
  assert.deepEqual(harness.calls.autoMarker, ['session-a'])
  assert.deepEqual(harness.calls.lock, [{ id: 'session-a', access: 'write' }])
  assert.deepEqual(harness.calls.lockClose, ['session-a'])
  assert.deepEqual(harness.calls.events, [['api-session/removed', 'session-a']])
})

test('distinguishes working sessions from idle sessions loaded in this run', async t => {
  const harness = await createHarness(t, [
    { id: 'session-live', live: true },
    { id: 'session-agent', agent: true },
    { id: 'session-working', activity: [{ kind: 'turn' }] },
    { id: 'session-idle' },
  ])
  const response = await handleDeleteRequest(harness.ctx, request({
    sessionIds: ['session-live', 'session-agent', 'session-working', 'session-idle'],
  }))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.deepEqual(body.deleted, [{ sessionId: 'session-idle', warnings: [] }])
  assert.deepEqual(body.failed, [
    { sessionId: 'session-live', code: 'loaded' },
    { sessionId: 'session-agent', code: 'loaded' },
    { sessionId: 'session-working', code: 'active' },
  ])
  for (const id of ['session-live', 'session-agent', 'session-working']) {
    await fs.access(harness.records.get(id).dir)
  }
  await assert.rejects(fs.access(harness.records.get('session-idle').dir))
  assert.deepEqual(harness.calls.events, [['api-session/removed', 'session-idle']])
})

test('fails closed when the activity waterfall rejects', async t => {
  const harness = await createHarness(t, [{ id: 'session-a', activityError: true }])
  const response = await handleDeleteRequest(harness.ctx, request({ sessionIds: ['session-a'] }))
  const body = await response.json()
  assert.deepEqual(body.failed, [{ sessionId: 'session-a', code: 'busy' }])
  await fs.access(harness.records.get('session-a').dir)
  assert.deepEqual(harness.calls.cache, [])
})

test('reports missing, unsupported backends, and off-layout paths without touching them', async t => {
  const harness = await createHarness(t)
  const outsideDir = path.join(harness.tempRoot, 'elsewhere', 'session-b')
  const outsideLog = path.join(outsideDir, 'session.v4.jsonl.zstd')
  await fs.mkdir(outsideDir, { recursive: true })
  await fs.writeFile(outsideLog, 'do not delete')
  const wrongDirectoryDir = path.join(harness.projectRoot, 'session-other')
  const wrongDirectoryLog = path.join(wrongDirectoryDir, 'session.v4.jsonl.zstd')
  await fs.mkdir(wrongDirectoryDir, { recursive: true })
  await fs.writeFile(wrongDirectoryLog, 'do not delete')
  await createHarnessInto(harness, [
    { id: 'session-sqlite', location: { kind: 'sqlite', path: outsideLog } },
    { id: 'session-b', location: { kind: 'jsonl', path: outsideLog } },
    { id: 'session-c', location: { kind: 'jsonl', path: wrongDirectoryLog } },
    { id: 'session-unmaterialized', location: null, createFile: false },
  ])
  const response = await handleDeleteRequest(harness.ctx, request({
    sessionIds: ['session-missing', 'session-sqlite', 'session-b', 'session-c', 'session-unmaterialized'],
  }))
  const body = await response.json()
  assert.deepEqual(body.failed, [
    { sessionId: 'session-missing', code: 'not-found' },
    { sessionId: 'session-sqlite', code: 'unsupported' },
    { sessionId: 'session-b', code: 'unsupported' },
    { sessionId: 'session-c', code: 'unsupported' },
    { sessionId: 'session-unmaterialized', code: 'unsupported' },
  ])
  assert.deepEqual(body.deleted, [])
  await fs.access(outsideLog)
  await fs.access(wrongDirectoryLog)
  assert.deepEqual(harness.calls.cache, [])
})

async function createHarnessInto(harness, specs) {
  for (const spec of specs) {
    harness.records.set(spec.id, {
      ...spec,
      dir: spec.dir ?? path.join(harness.projectRoot, spec.id),
      live: false,
      agent: false,
      activity: [],
      location: spec.location === null ? undefined : spec.location,
    })
  }
}

test('rejects invalid requests before touching any session', async t => {
  const harness = await createHarness(t, [{ id: 'session-a' }])
  const cases = [
    [request(null, { method: 'GET' }), 405, 'method-not-allowed'],
    [request({ sessionIds: ['session-a'] }, { headers: { 'content-type': 'text/plain' } }), 415, 'unsupported-media-type'],
    [request(null, { raw: '{not json' }), 400, 'invalid-request'],
    [request({}), 400, 'invalid-request'],
    [request({ sessionIds: [] }), 400, 'invalid-session-ids'],
    [request({ sessionIds: ['session-a', 7] }), 400, 'invalid-session-ids'],
    [request({ sessionIds: ['a'.repeat(513)] }), 400, 'invalid-session-ids'],
    [request({ sessionIds: ['session-a'], extra: true }), 400, 'invalid-request'],
    [request({ sessionIds: Array.from({ length: 501 }, (_, index) => `session-${index}`) }), 400, 'too-many-sessions'],
  ]
  for (const [req, status, error] of cases) {
    const response = await handleDeleteRequest(harness.ctx, req)
    assert.equal(response.status, status)
    assert.deepEqual(await response.json(), { ok: false, error })
  }
  await fs.access(harness.records.get('session-a').dir)
  assert.deepEqual(harness.calls.stat, [])
  assert.deepEqual(harness.calls.events, [])
})

test('deduplicates repeated session ids within one batch', async t => {
  const harness = await createHarness(t, [{ id: 'session-a' }])
  const response = await handleDeleteRequest(harness.ctx, request({
    sessionIds: ['session-a', 'session-a', 'session-a'],
  }))
  const body = await response.json()
  assert.deepEqual(body.deleted, [{ sessionId: 'session-a', warnings: [] }])
  assert.deepEqual(body.failed, [])
  assert.deepEqual(harness.calls.cache, ['session-a'])
  assert.deepEqual(harness.calls.events, [['api-session/removed', 'session-a']])
})

test('reports cleanup warnings after the session log was already removed', async t => {
  const harness = await createHarness(t, [{ id: 'session-a' }], {
    failArchive: true,
    failPin: true,
    failDetach: (id, workspace) => workspace === 'ws-1',
    failCache: true,
    failAutoDecide: true,
    failAutoMarker: true,
  })
  const response = await handleDeleteRequest(harness.ctx, request({ sessionIds: ['session-a'] }))
  const body = await response.json()
  assert.equal(body.ok, true)
  assert.equal(body.deleted.length, 1)
  assert.deepEqual(body.deleted[0], {
    sessionId: 'session-a',
    warnings: ['archive', 'pin', 'workspace', 'projection-cache', 'auto-resume', 'auto-resume-marker'],
  })
  assert.deepEqual(body.warnings, [
    { sessionId: 'session-a', code: 'archive' },
    { sessionId: 'session-a', code: 'pin' },
    { sessionId: 'session-a', code: 'workspace' },
    { sessionId: 'session-a', code: 'projection-cache' },
    { sessionId: 'session-a', code: 'auto-resume' },
    { sessionId: 'session-a', code: 'auto-resume-marker' },
  ])
  await assert.rejects(fs.access(harness.records.get('session-a').dir))
  assert.deepEqual(harness.calls.events, [['api-session/removed', 'session-a']])
})

test('skips a session already being deleted by a concurrent call', async t => {
  const harness = await createHarness(t, [{ id: 'session-a' }])
  const inFlight = new Set(['session-a'])
  const result = await deleteSessions(harness.ctx, ['session-a'], inFlight)
  assert.deepEqual(result.deleted, [])
  assert.deepEqual(result.failed, [{ sessionId: 'session-a', code: 'busy' }])
  await fs.access(harness.records.get('session-a').dir)
  assert.equal(inFlight.has('session-a'), true)
  assert.deepEqual(harness.calls.stat, [])
})

test('returns an internal failure without deleting when storage lookup rejects', async t => {
  const harness = await createHarness(t, [{ id: 'session-a', statError: true }])
  const response = await handleDeleteRequest(harness.ctx, request({ sessionIds: ['session-a'] }))
  const body = await response.json()
  assert.deepEqual(body.failed, [{ sessionId: 'session-a', code: 'internal' }])
  await fs.access(harness.records.get('session-a').dir)
  assert.deepEqual(harness.calls.cache, [])
})

test('treats a contested backend write claim as busy without deleting', async t => {
  const harness = await createHarness(t, [{ id: 'session-a' }], { lockFailure: true })
  const response = await handleDeleteRequest(harness.ctx, request({ sessionIds: ['session-a'] }))
  const body = await response.json()
  assert.deepEqual(body.deleted, [])
  assert.deepEqual(body.failed, [{ sessionId: 'session-a', code: 'busy' }])
  await fs.access(harness.records.get('session-a').dir)
  assert.deepEqual(harness.calls.lock, [{ id: 'session-a', access: 'write' }])
  assert.deepEqual(harness.calls.lockClose, [])
  assert.deepEqual(harness.calls.cache, [])
  assert.deepEqual(harness.calls.events, [])
})
