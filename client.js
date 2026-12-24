/* global window, document, fetch, Intl, AbortController */
/**
 * Browser half of the session manager bundle.
 *
 * Registered through the loader-owned module table, so the host supplies React
 * and locale without this package bundling either runtime. The panel reads the
 * same live session and workspace snapshots as the built-in sidebar; deletion
 * talks to the authenticated Host route owned by this bundle's Host half.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-session-manager',
  factory(require) {
    const React = require('react')
    const {
      useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore,
    } = React
    const h = React.createElement

    const NS = 'sessionManager'
    const PANEL_ID = 'session-manager'
    const DELETE_ROUTE = 'api/session-manager.delete'
    const CLIENT_BATCH_SIZE = 200
    const MAX_BATCH = 500
    const MAX_ID_LENGTH = 512

    const zh = {
      panel: '会话管理',
      title: '会话管理',
      intro: '筛选、归档、取消归档并清理本机保存的会话记录。',
      searchLabel: '搜索会话',
      searchPlaceholder: '搜索标题、Session ID、工作区或路径',
      clearSearch: '清除搜索',
      filterLabel: '按归档状态筛选',
      filterAll: '全部',
      filterActive: '未归档',
      filterArchived: '已归档',
      listSeparator: '、',
      moreNames: ' 等 {n} 个',
      totalTitle: '共 {n} 个会话',
      selectedCount: '已选 {n} 个',
      selectedHidden: '其中 {n} 个在当前结果',
      selectedInView: '均在当前结果中',
      selectionEmpty: '勾选会话后可批量归档、取消归档或删除',
      selectAll: '全选',
      selectAllResults: '全选当前结果',
      deselectResults: '取消全选当前结果',
      invert: '反选',
      invertTitle: '反选当前筛选与搜索结果',
      clearSelection: '清空',
      archiveSelected: '归档',
      archiveSelectedCount: '归档（{n}）',
      archiveTitle: '归档选中的未归档会话；正在运行的会话会跳过',
      unarchiveSelected: '取消归档',
      unarchiveSelectedCount: '取消归档（{n}）',
      unarchiveTitle: '将选中的已归档会话恢复到未归档列表',
      archiving: '正在归档…',
      unarchiving: '正在取消归档…',
      deleteSelected: '删除选中',
      deleteSelectedCount: '删除选中（{n}）',
      listLabel: '会话列表',
      columnSession: '会话',
      columnWorkspace: '工作区',
      columnState: '状态',
      columnUpdated: '最近活动',
      selectRow: '选择会话“{title}”',
      selectAllRows: '全选当前结果中的 {n} 个会话',
      deselectAllRows: '取消选择当前结果中的 {n} 个会话',
      ungrouped: '未分组',
      archived: '已归档',
      active: '未归档',
      running: '正在运行',
      blank: '空白会话',
      untitled: '未命名会话',
      updatedUnavailable: '—',
      loading: '正在读取会话…',
      loadingHint: '会话列表载入后会显示在这里。',
      emptyNoneTitle: '还没有会话',
      emptyNoneDesc: '新建的会话会出现在这里，之后可以按归档状态整理。',
      emptyFilterArchivedTitle: '暂无已归档会话',
      emptyFilterArchivedDesc: '归档后的会话会归到这里，方便与日常对话分开。',
      emptyFilterActiveTitle: '暂无未归档会话',
      emptyFilterActiveDesc: '当前会话都已归档，可在“已归档”中查看。',
      emptySearchTitle: '没有匹配的会话',
      emptySearchDesc: '试试缩短关键词，或切换归档筛选。',
      viewAll: '查看全部会话',
      viewActive: '查看未归档会话',
      viewArchived: '查看已归档会话',
      clearFilters: '清除搜索与筛选',
      footnote: '归档与取消归档可随时恢复；删除会永久移除本地会话日志及相关索引；正在运行或被占用的会话会跳过。项目文件不受影响。',
      dialogTitleOne: '永久删除 1 个会话？',
      dialogTitleMany: '永久删除 {n} 个会话？',
      dialogSub: '确认要永久删除所选的 {n} 个会话吗？',
      dialogListLabel: '已选会话预览',
      dialogDesc: '会话日志、归档与置顶记录、工作区归属及投影缓存会被永久移除，无法撤销。项目文件和工作区本身不会被删除。在本次 DSH 运行期间打开过或仍载入的会话会被跳过，重启 DSH 后可再删除。',
      dialogSummaryArchived: '{n} 个已归档',
      dialogSummaryActive: '{n} 个未归档',
      dialogSummaryRunning: '{n} 个正在运行',
      dialogMore: '另有 {n} 个已选会话未在此处展开',
      dialogRunningWarning: '其中有 {n} 个会话正在运行。删除时会自动跳过它们；如需删除，请先停止相关任务。',
      dialogCancel: '取消',
      dialogConfirmOne: '永久删除 1 个会话',
      dialogConfirmMany: '永久删除 {n} 个会话',
      dialogDeleting: '正在删除…',
      dialogErrorGeneric: '删除请求失败。请确认 DeepSeek Harness 正在运行，然后重试。',
      dialogErrorAborted: '删除请求已中断，请重试。',
      outcomeDeletedOne: '已永久删除 1 个会话。',
      outcomeDeletedMany: '已永久删除 {n} 个会话。',
      outcomeArchivedOne: '已归档 1 个会话。',
      outcomeArchivedMany: '已归档 {n} 个会话。',
      outcomeArchivePartial: '已归档部分会话，仍有 {n} 个未归档。',
      outcomeArchiveNone: '所选 {n} 个会话均未归档。',
      outcomeUnarchivedOne: '已取消归档 1 个会话。',
      outcomeUnarchivedMany: '已取消归档 {n} 个会话。',
      outcomeUnarchivePartial: '已取消部分会话的归档，仍有 {n} 个未取消。',
      outcomeUnarchiveNone: '所选 {n} 个会话均未取消归档。',
      outcomePartial: '已删除部分会话，仍有 {n} 个未删除。',
      outcomeNoneDeleted: '所选 {n} 个会话均未删除。',
      outcomeSkippedDelete: '有 {n} 个会话未删除：{reasons}',
      outcomeSkippedArchive: '有 {n} 个会话未归档：{reasons}',
      outcomeSkippedUnarchive: '有 {n} 个会话未取消归档：{reasons}',
      outcomeFailedNames: '未成功：{names}',
      outcomeReasonActive: '正在运行或使用中 {n} 个',
      outcomeReasonLoaded: '本次运行中已载入 {n} 个（重启 DSH 后可再删除）',
      outcomeReasonBusy: '正被其他操作处理 {n} 个',
      outcomeReasonNotFound: '已不存在 {n} 个',
      outcomeReasonUnsupported: '当前存储不支持删除 {n} 个',
      outcomeReasonInvalid: '参数无效 {n} 个',
      outcomeReasonRequestFailed: '请求失败 {n} 个',
      outcomeReasonOther: '操作失败 {n} 个',
      outcomeWarnings: '有 {n} 项辅助记录未能清理，不影响会话日志已删除的结果。',
      outcomeDismiss: '关闭操作结果',
    }

    const en = {
      panel: 'Session manager',
      title: 'Session manager',
      intro: 'Filter, archive, unarchive, and clean up conversations stored on this machine.',
      searchLabel: 'Search sessions',
      searchPlaceholder: 'Search title, Session ID, workspace, or path',
      clearSearch: 'Clear search',
      filterLabel: 'Filter by archive state',
      filterAll: 'All',
      filterActive: 'Unarchived',
      filterArchived: 'Archived',
      listSeparator: ', ',
      moreNames: ' and {n} more',
      totalTitle: '{n} sessions in total',
      selectedCount: '{n} selected',
      selectedHidden: '{n} in current results',
      selectedInView: 'all in current results',
      selectionEmpty: 'Select sessions to archive, unarchive, or delete them in bulk',
      selectAll: 'Select all',
      selectAllResults: 'Select all current results',
      deselectResults: 'Deselect all current results',
      invert: 'Invert',
      invertTitle: 'Invert selection within current filters and search results',
      clearSelection: 'Clear',
      archiveSelected: 'Archive',
      archiveSelectedCount: 'Archive ({n})',
      archiveTitle: 'Archive selected unarchived sessions; running sessions are skipped',
      unarchiveSelected: 'Unarchive',
      unarchiveSelectedCount: 'Unarchive ({n})',
      unarchiveTitle: 'Restore selected archived sessions to the unarchived list',
      archiving: 'Archiving…',
      unarchiving: 'Unarchiving…',
      deleteSelected: 'Delete selected',
      deleteSelectedCount: 'Delete selected ({n})',
      listLabel: 'Session list',
      columnSession: 'Session',
      columnWorkspace: 'Workspace',
      columnState: 'State',
      columnUpdated: 'Last activity',
      selectRow: 'Select session “{title}”',
      selectAllRows: 'Select all {n} sessions in current results',
      deselectAllRows: 'Deselect all {n} sessions in current results',
      ungrouped: 'Ungrouped',
      archived: 'Archived',
      active: 'Unarchived',
      running: 'Running',
      blank: 'Blank',
      untitled: 'Untitled session',
      updatedUnavailable: '—',
      loading: 'Reading sessions…',
      loadingHint: 'The session list will appear here when it loads.',
      emptyNoneTitle: 'No sessions yet',
      emptyNoneDesc: 'New sessions will appear here, ready to organize by archive state.',
      emptyFilterArchivedTitle: 'No archived sessions',
      emptyFilterArchivedDesc: 'Archived conversations will collect here, apart from daily chats.',
      emptyFilterActiveTitle: 'No unarchived sessions',
      emptyFilterActiveDesc: 'Every session is archived. Open Archived to see them.',
      emptySearchTitle: 'No matching sessions',
      emptySearchDesc: 'Try a shorter keyword or switch the archive filter.',
      viewAll: 'View all sessions',
      viewActive: 'View unarchived sessions',
      viewArchived: 'View archived sessions',
      clearFilters: 'Clear search and filters',
      footnote: 'Archive and unarchive can be reversed at any time. Deleting permanently removes local session logs and related indexes; running or in-use sessions are skipped. Project files are not affected.',
      dialogTitleOne: 'Permanently delete 1 session?',
      dialogTitleMany: 'Permanently delete {n} sessions?',
      dialogSub: 'Permanently delete the {n} selected sessions?',
      dialogListLabel: 'Selected sessions preview',
      dialogDesc: 'Session logs, archive and pin records, workspace membership, and projection caches are permanently removed without undo. Project files and Workspaces themselves are not deleted. Sessions opened or still loaded during this DSH run are skipped and can be deleted after restarting DSH.',
      dialogSummaryArchived: '{n} archived',
      dialogSummaryActive: '{n} unarchived',
      dialogSummaryRunning: '{n} running',
      dialogMore: '{n} more selected sessions are not expanded here',
      dialogRunningWarning: '{n} of these sessions are running. They will be skipped during deletion; stop their work first to delete them.',
      dialogCancel: 'Cancel',
      dialogConfirmOne: 'Permanently delete 1 session',
      dialogConfirmMany: 'Permanently delete {n} sessions',
      dialogDeleting: 'Deleting…',
      dialogErrorGeneric: 'The delete request failed. Check that DeepSeek Harness is running, then try again.',
      dialogErrorAborted: 'The delete request was interrupted. Try again.',
      outcomeDeletedOne: 'Permanently deleted 1 session.',
      outcomeDeletedMany: 'Permanently deleted {n} sessions.',
      outcomeArchivedOne: 'Archived 1 session.',
      outcomeArchivedMany: 'Archived {n} sessions.',
      outcomeArchivePartial: 'Partially archived; {n} sessions remain unarchived.',
      outcomeArchiveNone: 'None of the {n} selected sessions were archived.',
      outcomeUnarchivedOne: 'Unarchived 1 session.',
      outcomeUnarchivedMany: 'Unarchived {n} sessions.',
      outcomeUnarchivePartial: 'Partially unarchived; {n} sessions remain archived.',
      outcomeUnarchiveNone: 'None of the {n} selected sessions were unarchived.',
      outcomePartial: 'Partially deleted; {n} sessions remain undeleted.',
      outcomeNoneDeleted: 'None of the {n} selected sessions were deleted.',
      outcomeSkippedDelete: '{n} sessions were not deleted: {reasons}',
      outcomeSkippedArchive: '{n} sessions were not archived: {reasons}',
      outcomeSkippedUnarchive: '{n} sessions were not unarchived: {reasons}',
      outcomeFailedNames: 'Not changed: {names}',
      outcomeReasonActive: 'running or in use: {n}',
      outcomeReasonLoaded: 'loaded in this run: {n} (restart DSH before deleting)',
      outcomeReasonBusy: 'busy: {n}',
      outcomeReasonNotFound: 'no longer present: {n}',
      outcomeReasonUnsupported: 'storage unsupported: {n}',
      outcomeReasonInvalid: 'invalid request: {n}',
      outcomeReasonRequestFailed: 'request failed: {n}',
      outcomeReasonOther: 'operation failed: {n}',
      outcomeWarnings: '{n} auxiliary records could not be cleaned up; the session logs were still deleted.',
      outcomeDismiss: 'Dismiss result',
    }

    // Native application icon shown in the sidebar row (16px) and as the
    // visual mark in results and the confirmation dialog. Stroke inherits the
    // host theme through currentColor.
    function ArchiveIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false',
      },
        h('path', { d: 'M4 7.5h16v11A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5z' }),
        h('path', { d: 'M3.2 4.5h17.6v3H3.2z' }),
        h('path', { d: 'M9 12h6' }),
      )
    }

    function UnarchiveIcon({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false',
      },
        h('path', { d: 'M4 7.5h16v11A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5z' }),
        h('path', { d: 'M3.2 4.5h17.6v3H3.2z' }),
        h('path', { d: 'M12 16.5v-5.2M9.4 13.8 12 11.2l2.6 2.6' }),
      )
    }

    function SearchIcon() {
      return h('svg', {
        width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round',
        'aria-hidden': true, focusable: 'false',
      },
        h('circle', { cx: 10.5, cy: 10.5, r: 6.5 }),
        h('path', { d: 'm15.5 15.5 4.2 4.2' }),
      )
    }

    function CloseIcon({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round',
        'aria-hidden': true, focusable: 'false',
      },
        h('path', { d: 'M6 6l12 12M18 6 6 18' }),
      )
    }

    function CheckCircleIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false',
      },
        h('circle', { cx: 12, cy: 12, r: 8.5 }),
        h('path', { d: 'm8.2 12.2 2.5 2.5 5.1-5.3' }),
      )
    }

    function WarningIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false',
      },
        h('path', { d: 'M12 4.2 21 19.5H3z' }),
        h('path', { d: 'M12 9.5v4.4M12 16.8v.2' }),
      )
    }

    function TrashIcon({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false',
      },
        h('path', { d: 'M4.5 7h15M9.3 7V4.8h5.4V7M6.7 7l.8 12.1h9l.8-12.1M10.2 10.5v5.4M13.8 10.5v5.4' }),
      )
    }

    function EmptyArchiveArt() {
      return h('svg', {
        className: 'dsm-emptyArt', viewBox: '0 0 84 64', fill: 'none',
        'aria-hidden': true, focusable: 'false',
      },
        h('rect', { x: 12, y: 15, width: 52, height: 39, rx: 6, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('path', { d: 'M9 10.5h58v9H9z', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round' }),
        h('path', { d: 'M33 31h10', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
        h('circle', { cx: 64, cy: 46, r: 12, fill: 'var(--dsw-alias-bg-layer-1)', stroke: 'currentColor', strokeWidth: 1.5 }),
        h('path', { d: 'M64 40.5v11M58.5 46h11', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }),
      )
    }

    function CheckControl({ checked, mixed, label, onToggle }) {
      return h('button', {
        type: 'button', role: 'checkbox',
        'aria-checked': mixed ? 'mixed' : (checked ? 'true' : 'false'),
        'aria-label': label, className: 'dsm-check', onClick: onToggle,
      },
        h('span', {
          className: 'dsm-checkBox', 'aria-hidden': true,
        }, checked && !mixed
          ? h('span', { className: 'dsm-checkMark' })
          : mixed ? h('span', { className: 'dsm-checkMixedMark' }) : null),
      )
    }

    function createObservable(initial) {
      let state = initial
      const listeners = new Set()
      return {
        get: () => state,
        set(next) {
          if (Object.is(next, state)) return
          state = next
          for (const listener of [...listeners]) {
            try { listener() } catch (error) { console.error('[session-manager] listener failed:', error) }
          }
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    /**
     * Shared modal state. The page snapshots the selected rows when it opens
     * the dialog, so later list updates cannot change what the confirmation
     * describes; the page receives the settled per-session outcome back.
     */
    function createDeleteController() {
      const store = createObservable({
        open: false, busy: false, items: [], error: null, onSettled: null,
      })
      const lifetime = new AbortController()
      let disposed = false

      const open = (items, onSettled) => {
        if (disposed || items.length === 0) return
        store.set({ open: true, busy: false, items, error: null, onSettled })
      }

      const dismiss = () => {
        const current = store.get()
        if (current.busy) return
        store.set({ open: false, busy: false, items: [], error: null, onSettled: null })
      }

      const postIds = async (sessionIds, signal) => {
        const response = await fetch(DELETE_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionIds }),
          signal,
        })
        let data = null
        try { data = await response.json() } catch {}
        if (!response.ok || !data || data.ok !== true || !Array.isArray(data.deleted)
          || !Array.isArray(data.failed)) {
          const error = new Error('session-manager delete request failed')
          error.code = 'DSM_REQUEST_FAILED'
          throw error
        }
        return {
          deleted: data.deleted.map(entry => ({
            sessionId: String(entry.sessionId),
            warnings: Array.isArray(entry.warnings) ? entry.warnings : [],
          })),
          failed: data.failed.map(entry => ({
            sessionId: String(entry.sessionId),
            code: typeof entry.code === 'string' ? entry.code : 'internal',
          })),
          warnings: Array.isArray(data.warnings) ? data.warnings.map(entry => ({
            sessionId: String(entry.sessionId),
            code: typeof entry.code === 'string' ? entry.code : 'cleanup',
          })) : [],
        }
      }

      const confirm = async () => {
        const current = store.get()
        if (disposed || !current.open || current.busy || current.items.length === 0) return
        const ids = current.items.map(item => item.id)
        const completed = { deleted: [], failed: [], warnings: [] }
        store.set({ ...current, busy: true, error: null })
        try {
          for (let start = 0; start < ids.length; start += CLIENT_BATCH_SIZE) {
            const chunk = ids.slice(start, start + CLIENT_BATCH_SIZE)
            let result
            try {
              result = await postIds(chunk, lifetime.signal)
            } catch (error) {
              if (disposed || (error && error.name === 'AbortError')) return
              // The server may have accepted some earlier batches. Anything
              // after a transport/HTTP failure stays accounted for as failed
              // so the outcome banner can name it and keep it selected.
              for (const id of chunk) completed.failed.push({ sessionId: id, code: 'request-failed' })
              for (const rest of ids.slice(start + CLIENT_BATCH_SIZE)) {
                completed.failed.push({ sessionId: rest, code: 'request-failed' })
              }
              break
            }
            completed.deleted.push(...result.deleted)
            completed.failed.push(...result.failed)
            completed.warnings.push(...result.warnings)
          }
          if (disposed) return
          const state = store.get()
          store.set({ open: false, busy: false, items: [], error: null, onSettled: null })
          state.onSettled?.(completed)
        } catch (error) {
          if (disposed) return
          const state = store.get()
          store.set({
            ...state, busy: false,
            error: error && error.name === 'AbortError' ? 'aborted' : 'generic',
          })
        }
      }

      const dispose = () => {
        disposed = true
        lifetime.abort()
        store.set({ open: false, busy: false, items: [], error: null, onSettled: null })
      }

      return { store, open, dismiss, confirm, dispose }
    }

    function shortSessionId(id) {
      const text = String(id)
      if (text.startsWith('session-') && text.length > 22) return `session-${text.slice(8, 16)}…`
      if (text.length > 22) return `${text.slice(0, 12)}…${text.slice(-6)}`
      return text
    }

    const dateFormatterCache = new Map()
    function dateFormatter(options) {
      const key = `${options.year || ''}|${options.month || ''}|${options.day || ''}|${options.hour || ''}|${options.minute || ''}`
      let formatter = dateFormatterCache.get(key)
      if (!formatter) {
        try { formatter = new Intl.DateTimeFormat(undefined, options) }
        catch { formatter = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }) }
        dateFormatterCache.set(key, formatter)
      }
      return formatter
    }

    function formatUpdatedAt(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return null
      const date = new Date(ms)
      if (Number.isNaN(date.getTime())) return null
      const now = new Date()
      const sameYear = date.getFullYear() === now.getFullYear()
      return dateFormatter(sameYear
        ? { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }
        : { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
    }

    function titleOf(session, fallback) {
      const title = typeof session.title === 'string' && session.title.trim() !== ''
        ? session.title
        : (typeof session.displayTitle === 'string' && session.displayTitle.trim() !== ''
          ? session.displayTitle : '')
      return title || fallback
    }

    function archiveFailureCode(error) {
      const rpc = error && typeof error === 'object' ? error.rpcError : undefined
      const code = rpc && typeof rpc.code === 'string' ? rpc.code : ''
      if (code === 'workspace/session-active' || code === 'workspace/sessions-active') return 'active'
      if (code.endsWith('/not-found') || code.includes('unknown-session')) return 'not-found'
      if (code === 'gateway/carrier-lost' || code === 'gateway/cancelled') return 'busy'
      return 'other'
    }

    function styleText() {
      return `
.dsm-page {
  box-sizing: border-box;
  height: 100%;
  overflow-y: auto;
  container-type: inline-size;
  container-name: dsm-page;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 20px;
  scrollbar-gutter: stable;
}
.dsm-inner {
  box-sizing: border-box;
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding: 28px clamp(20px, 4vw, 48px) 64px;
}
html[data-platform="darwin"] .dsm-inner {
  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
}
.dsm-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.dsm-heading { min-width: 0; }
.dsm-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; letter-spacing: 0; }
.dsm-intro { margin: 6px 0 0; max-width: 64ch; color: var(--dsw-alias-label-secondary); line-height: 20px; }
.dsm-headMark { flex: none; padding-top: 7px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.dsm-toolbar { display: flex; align-items: stretch; justify-content: space-between; gap: 12px 16px; flex-wrap: wrap; margin-top: 24px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dsm-filters { display: flex; align-items: stretch; gap: 2px; flex-wrap: wrap; }
.dsm-filter { position: relative; display: inline-flex; align-items: center; gap: 7px; min-height: 40px; padding: 8px 10px 10px; border: 0; border-radius: 6px 6px 0 0; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; cursor: pointer; }
.dsm-filter:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsm-filter[aria-pressed="true"] { color: var(--dsw-alias-label-primary); font-weight: 600; }
.dsm-filter[aria-pressed="true"]::after { content: ""; position: absolute; left: 10px; right: 10px; bottom: -1px; height: 2px; border-radius: 2px 2px 0 0; background: var(--dsw-alias-brand-primary); }
.dsm-filterCount { display: inline-flex; align-items: center; justify-content: center; min-width: 24px; height: 20px; padding: 0 6px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 20px; font-weight: 500; font-variant-numeric: tabular-nums; }
.dsm-filter[aria-pressed="true"] .dsm-filterCount { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsm-search { position: relative; display: flex; align-items: center; flex: 0 1 320px; min-width: 220px; align-self: center; margin: 0 0 7px; }
.dsm-searchIcon { position: absolute; left: 10px; display: inline-flex; color: var(--dsw-alias-label-tertiary); pointer-events: none; }
.dsm-searchInput { box-sizing: border-box; width: 100%; height: 32px; padding: 0 32px 0 32px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; outline: none; }
.dsm-searchInput::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1; }
.dsm-searchInput:focus { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, transparent); }
.dsm-clearSearch { position: absolute; right: 4px; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dsm-clearSearch:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsm-actions { display: flex; align-items: center; justify-content: space-between; gap: 10px 12px; flex-wrap: wrap; margin-top: 16px; min-height: 32px; }
.dsm-selection { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; min-width: 0; color: var(--dsw-alias-label-secondary); }
.dsm-selectionCount { color: var(--dsw-alias-label-primary); font-weight: 600; font-variant-numeric: tabular-nums; }
.dsm-selectionDetail { color: var(--dsw-alias-label-tertiary); font-size: 12px; font-variant-numeric: tabular-nums; }
.dsm-selectionNone { color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dsm-actionGroup { display: flex; align-items: center; gap: 6px 8px; flex-wrap: wrap; }
.dsm-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box; min-height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-weight: 500; line-height: 20px; cursor: pointer; white-space: nowrap; }
.dsm-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsm-btn:active { background: var(--dsw-alias-interactive-bg-active); }
.dsm-btn[aria-disabled="true"], .dsm-btn:disabled { opacity: .45; cursor: not-allowed; }
.dsm-btn[aria-disabled="true"]:hover, .dsm-btn:disabled:hover { background: transparent; }
.dsm-btnDangerSolid[aria-disabled="true"]:hover, .dsm-btnDangerSolid:disabled:hover { background: var(--dsw-alias-state-error-primary); }
.dsm-btnQuiet { padding: 0 8px; border-color: transparent; color: var(--dsw-alias-label-secondary); }
.dsm-btnQuiet:hover { color: var(--dsw-alias-label-primary); }
.dsm-btnDanger { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 48%, var(--dsw-alias-border-l2)); color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 6%, transparent); }
.dsm-btnDanger:hover { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); }
.dsm-btnDangerSolid { border-color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-label-primary-foreground); }
.dsm-btnDangerSolid:hover { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 88%, var(--dsw-alias-label-primary)); }
.dsm-btnDangerSolid:active { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 78%, var(--dsw-alias-label-primary)); }
.dsm-outcome { display: flex; align-items: flex-start; gap: 10px; margin-top: 16px; padding: 11px 12px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-success-primary) 34%, var(--dsw-alias-border-l2)); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.dsm-outcome.isWarning { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, var(--dsw-alias-border-l2)); }
.dsm-outcome.isError { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, var(--dsw-alias-border-l2)); }
.dsm-outcomeIcon { flex: none; display: inline-flex; margin-top: 2px; color: var(--dsw-alias-state-success-primary); }
.dsm-outcome.isWarning .dsm-outcomeIcon, .dsm-outcome.isError .dsm-outcomeIcon { color: var(--dsw-alias-state-warn-primary); }
.dsm-outcome.isError .dsm-outcomeIcon { color: var(--dsw-alias-state-error-primary); }
.dsm-outcomeBody { flex: 1; min-width: 0; }
.dsm-outcomeTitle { font-weight: 600; }
.dsm-outcomeText { margin-top: 1px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.dsm-outcomeClose { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dsm-outcomeClose:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsm-list { margin-top: 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; overflow: hidden; background: var(--dsw-alias-bg-layer-1); }
.dsm-listHead { display: grid; grid-template-columns: 32px minmax(0, 1.65fr) minmax(0, 1.2fr); align-items: center; gap: 12px; min-height: 36px; padding: 6px 14px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-caption); font-size: 12px; font-weight: 500; }
.dsm-headCheck { display: inline-flex; align-items: center; justify-content: center; }
.dsm-headMeta { display: grid; grid-template-columns: minmax(120px, 1fr) 112px 132px; align-items: center; gap: 12px; min-width: 0; }
.dsm-headCell { white-space: nowrap; }
.dsm-rows { display: block; margin: 0; padding: 0; list-style: none; }
.dsm-row { position: relative; display: grid; grid-template-columns: 32px minmax(0, 1.65fr) minmax(0, 1.2fr); align-items: center; gap: 12px; min-height: 58px; padding: 8px 14px; border-bottom: 1px solid var(--dsw-alias-border-l1); transition: background-color .12s ease; }
.dsm-row:last-child { border-bottom: 0; }
.dsm-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dsm-row[data-selected="true"] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-layer-1)); }
.dsm-row[data-selected="true"]:hover { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1)); }
.dsm-row[data-archived="true"]::before { content: ""; position: absolute; left: 0; top: 9px; bottom: 9px; width: 2px; border-radius: 0 2px 2px 0; background: var(--dsw-alias-border-l3); }
.dsm-rowCell { min-width: 0; }
.dsm-check { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-primary-foreground); cursor: pointer; }
.dsm-checkBox { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2); border-radius: 4px; background: var(--dsw-alias-bg-layer-1); }
.dsm-check:hover .dsm-checkBox { border-color: var(--dsw-alias-brand-primary); }
.dsm-check[aria-checked="true"] .dsm-checkBox, .dsm-check[aria-checked="mixed"] .dsm-checkBox { border-color: var(--dsw-alias-button-primary-fill); background: var(--dsw-alias-button-primary-fill); }
.dsm-checkMark { width: 9px; height: 5px; margin-top: -2px; border-left: 1.7px solid currentColor; border-bottom: 1.7px solid currentColor; transform: rotate(-45deg); }
.dsm-checkMixedMark { width: 8px; height: 2px; border-radius: 1px; background: currentColor; }
.dsm-titleCell { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.dsm-sessionTitle { overflow: hidden; color: var(--dsw-alias-label-primary); font-weight: 500; line-height: 20px; text-overflow: ellipsis; white-space: nowrap; }
.dsm-row[data-archived="true"] .dsm-sessionTitle { color: var(--dsw-alias-label-secondary); }
.dsm-sessionId { overflow: hidden; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.dsm-meta { display: grid; grid-template-columns: minmax(120px, 1fr) 112px 132px; align-items: center; gap: 12px; min-width: 0; }
.dsm-workspace { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.dsm-workspaceName { overflow: hidden; color: var(--dsw-alias-label-secondary); line-height: 20px; text-overflow: ellipsis; white-space: nowrap; }
.dsm-workspacePath { overflow: hidden; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; }
.dsm-tags { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; min-width: 0; }
.dsm-tag { display: inline-flex; align-items: center; gap: 4px; box-sizing: border-box; height: 20px; padding: 0 6px; border: 1px solid transparent; border-radius: 5px; font-size: 11px; line-height: 18px; white-space: nowrap; }
.dsm-tagArchived { background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); color: var(--dsw-alias-label-secondary); }
.dsm-tagActive { border-color: var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-secondary); }
.dsm-tagRunning { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, transparent); color: var(--dsw-alias-state-warn-label, var(--dsw-alias-state-warn-primary)); }
.dsm-tagBlank { background: transparent; border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-tertiary); }
.dsm-runningDot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.dsm-time { color: var(--dsw-alias-label-secondary); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.dsm-empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 48px 24px 52px; text-align: center; }
.dsm-emptyArt { width: 84px; height: 64px; margin-bottom: 4px; color: var(--dsw-alias-border-l3); }
.dsm-emptyTitle { color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 22px; font-weight: 600; }
.dsm-emptyDesc { max-width: 46ch; color: var(--dsw-alias-label-tertiary); }
.dsm-emptyAction { margin-top: 8px; }
.dsm-loading { padding: 16px 14px 18px; }
.dsm-loadingLabel { display: flex; align-items: center; gap: 8px; color: var(--dsw-alias-label-secondary); }
.dsm-spinner { width: 14px; height: 14px; border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); border-radius: 50%; animation: dsmSpin .9s linear infinite; }
.dsm-skeletonRows { display: flex; flex-direction: column; gap: 14px; margin-top: 18px; }
.dsm-skeletonRow { display: grid; grid-template-columns: 20px minmax(80px, 1.6fr) minmax(60px, 1fr) 86px; align-items: center; gap: 14px; }
.dsm-skeletonBar { height: 10px; border-radius: 5px; background: var(--dsw-alias-bg-skeleton, var(--dsw-alias-bg-layer-2)); opacity: .85; }
.dsm-skeletonHint { margin-top: 18px; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dsm-footnote { margin: 14px 2px 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.dsm-page button:focus-visible, .dsm-dialogLayer button:focus-visible, .dsm-searchInput:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }

.dsm-dialogLayer { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; box-sizing: border-box; padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px; pointer-events: auto; }
.dsm-dialogMask { position: absolute; inset: var(--dsh-frame-chrome-top, 0px) 0 0; background: var(--dsw-alias-bg-mask-1); backdrop-filter: var(--dsw-mask-blur); }
.dsm-dialog { position: relative; z-index: 1; display: flex; flex-direction: column; gap: 0; box-sizing: border-box; width: min(480px, 100%); max-height: 100%; overflow-y: auto; padding: 24px; border: 0; border-radius: var(--dsw-radius-panel); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); box-shadow: var(--dsw-elevation-prominent); font-family: inherit; font-size: 13px; line-height: 20px; }
.dsm-dialog:focus { outline: none; }
.dsm-dialogHead { display: flex; align-items: flex-start; gap: 12px; padding-right: 4px; }
.dsm-dialogMark { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; margin-top: 1px; border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); color: var(--dsw-alias-state-error-primary); }
.dsm-dialogTitle { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dsm-dialogSub { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); line-height: 20px; }
.dsm-dialogDesc { margin: 16px 0 0; color: var(--dsw-alias-label-secondary); line-height: 20px; }
.dsm-dialogSummary { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 14px; }
.dsm-dialogChip { display: inline-flex; align-items: center; height: 24px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12px; font-variant-numeric: tabular-nums; }
.dsm-dialogChip.isRunning { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 38%, var(--dsw-alias-border-l1)); color: var(--dsw-alias-state-warn-label, var(--dsw-alias-state-warn-primary)); }
.dsm-dialogList { margin: 14px 0 0; padding: 0; list-style: none; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; overflow: hidden; background: var(--dsw-alias-bg-layer-1); }
.dsm-dialogItem { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 36px; padding: 6px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dsm-dialogItem:last-child { border-bottom: 0; }
.dsm-dialogItemTitle { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsm-dialogMore { margin: 8px 0 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dsm-dialogWarning, .dsm-dialogError { display: flex; align-items: flex-start; gap: 8px; margin-top: 14px; padding: 10px 11px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 40%, var(--dsw-alias-border-l2)); border-radius: 9px; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 6%, transparent); color: var(--dsw-alias-label-primary); }
.dsm-dialogWarning svg { flex: none; margin-top: 2px; color: var(--dsw-alias-state-warn-primary); }
.dsm-dialogError { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, var(--dsw-alias-border-l2)); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, transparent); }
.dsm-dialogError svg { flex: none; margin-top: 2px; color: var(--dsw-alias-state-error-primary); }
.dsm-dialogFooter { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 22px; }
@keyframes dsmSpin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: no-preference) {
  .dsm-dialog { animation: dsmDialogEnter .16s ease-out; }
}
@keyframes dsmDialogEnter { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .dsm-spinner { animation: none; }
  .dsm-row { transition: none; }
}
@media (pointer: coarse) {
  .dsm-searchInput { font-size: 16px; }
}
@container dsm-page (max-width: 720px) {
  .dsm-inner { padding-top: 22px; padding-bottom: 44px; }
  .dsm-headMark { display: none; }
  .dsm-toolbar { gap: 8px; }
  .dsm-search { flex: 1 1 100%; min-width: 0; margin: 0 0 8px; order: 2; }
  .dsm-filters { order: 1; }
  .dsm-actions { align-items: flex-start; }
  .dsm-actionGroup { flex: 1 1 100%; }
  .dsm-actionGroup .dsm-btnDanger { margin-left: auto; }
  .dsm-listHead { display: none; }
  .dsm-row { grid-template-columns: 28px minmax(0, 1fr); grid-template-areas: "check title" "check meta"; align-items: start; column-gap: 8px; row-gap: 4px; min-height: 0; padding: 11px 12px 11px 8px; }
  .dsm-rowCellCheck { grid-area: check; padding-top: 1px; }
  .dsm-titleCell { grid-area: title; }
  .dsm-meta { grid-area: meta; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; }
  .dsm-workspace { flex: 1 1 100%; }
  .dsm-workspacePath { display: none; }
  .dsm-tags { order: 1; }
  .dsm-time { order: 2; margin-left: auto; }
}
@media (max-width: 720px) {
  .dsm-dialogLayer { padding: max(16px, var(--dsh-frame-overlay-top, 16px)) 12px 12px; align-items: flex-start; }
  .dsm-dialog { margin: auto 0; padding: 20px; max-height: 100%; }
  .dsm-dialogFooter { flex-wrap: wrap; }
  .dsm-dialogFooter .dsm-btn { flex: 1 1 auto; }
}
`
    }

    function Skeleton({ t }) {
      return h('div', { className: 'dsm-loading', role: 'status', 'aria-live': 'polite' },
        h('div', { className: 'dsm-loadingLabel' },
          h('span', { className: 'dsm-spinner', 'aria-hidden': true }),
          h('span', null, t('loading')),
        ),
        h('div', { className: 'dsm-skeletonRows', 'aria-hidden': true },
          [0, 1, 2, 3].map(index => h('div', { className: 'dsm-skeletonRow', key: index },
            h('span', { className: 'dsm-skeletonBar', style: { width: 16 } }),
            h('span', { className: 'dsm-skeletonBar', style: { width: `${72 - index * 7}%` } }),
            h('span', { className: 'dsm-skeletonBar', style: { width: '60%' } }),
            h('span', { className: 'dsm-skeletonBar', style: { width: '65%' } }),
          )),
        ),
        h('div', { className: 'dsm-skeletonHint' }, t('loadingHint')),
      )
    }

    function SessionRow({ row, selected, onToggle }) {
      const time = formatUpdatedAt(row.updatedAt)
      const title = row.title
      const selectLabel = row.selectLabel
      return h('li', {
        className: 'dsm-row',
        'data-session-id': row.id,
        'data-archived': row.archived ? 'true' : 'false',
        'data-selected': selected ? 'true' : 'false',
      },
        h('div', { className: 'dsm-rowCell dsm-rowCellCheck' },
          h(CheckControl, { checked: selected, label: selectLabel, onToggle }),
        ),
        h('div', { className: 'dsm-rowCell dsm-titleCell' },
          h('span', { className: 'dsm-sessionTitle', title }, title),
          h('span', { className: 'dsm-sessionId', title: row.id }, shortSessionId(row.id)),
        ),
        h('div', { className: 'dsm-rowCell dsm-meta' },
          h('div', { className: 'dsm-workspace' },
            h('span', { className: 'dsm-workspaceName', title: row.workspaceTitle }, row.workspaceTitle),
            row.cwd ? h('span', { className: 'dsm-workspacePath', title: row.cwd }, row.cwd) : null,
          ),
          h('div', { className: 'dsm-tags' },
            h('span', { className: `dsm-tag ${row.archived ? 'dsm-tagArchived' : 'dsm-tagActive'}` }, row.archiveLabel),
            row.running ? h('span', { className: 'dsm-tag dsm-tagRunning' },
              h('span', { className: 'dsm-runningDot', 'aria-hidden': true }),
              row.runningLabel,
            ) : null,
            row.blank ? h('span', { className: 'dsm-tag dsm-tagBlank' }, row.blankLabel) : null,
          ),
          h('span', { className: 'dsm-time', title: Number.isFinite(row.updatedAt) && row.updatedAt > 0 ? new Date(row.updatedAt).toISOString() : undefined },
            time ?? row.updatedLabel),
        ),
      )
    }

    function OutcomeBanner({ outcome, t, onDismiss, titleOfId }) {
      if (outcome === null) return null
      const succeededCount = outcome.succeeded.length
      const failedCount = outcome.failed.length
      const warnings = outcome.warnings ?? []
      const kind = outcome.kind
      const groups = new Map()
      for (const failure of outcome.failed) {
        const code = failure.code
        const key = code === 'active' || code === 'loaded' || code === 'busy' || code === 'not-found'
          || code === 'unsupported' || code === 'invalid' || code === 'request-failed' ? code : 'other'
        groups.set(key, (groups.get(key) ?? 0) + 1)
      }
      const reasonKeys = [
        ['active', 'outcomeReasonActive'], ['loaded', 'outcomeReasonLoaded'], ['busy', 'outcomeReasonBusy'],
        ['not-found', 'outcomeReasonNotFound'],
        ['unsupported', 'outcomeReasonUnsupported'], ['invalid', 'outcomeReasonInvalid'],
        ['request-failed', 'outcomeReasonRequestFailed'], ['other', 'outcomeReasonOther'],
      ]
      const reasons = reasonKeys
        .filter(([key]) => groups.has(key))
        .map(([key, label]) => t(label, { n: groups.get(key) }))
        .join(t('listSeparator'))
      const successText = kind === 'archive'
        ? (succeededCount === 1 ? t('outcomeArchivedOne') : t('outcomeArchivedMany', { n: succeededCount }))
        : kind === 'unarchive'
          ? (succeededCount === 1 ? t('outcomeUnarchivedOne') : t('outcomeUnarchivedMany', { n: succeededCount }))
          : (succeededCount === 1 ? t('outcomeDeletedOne') : t('outcomeDeletedMany', { n: succeededCount }))
      const partialText = kind === 'archive'
        ? t('outcomeArchivePartial', { n: failedCount })
        : kind === 'unarchive'
          ? t('outcomeUnarchivePartial', { n: failedCount })
          : t('outcomePartial', { n: failedCount })
      const noneText = kind === 'archive'
        ? t('outcomeArchiveNone', { n: failedCount })
        : kind === 'unarchive'
          ? t('outcomeUnarchiveNone', { n: failedCount })
          : t('outcomeNoneDeleted', { n: failedCount })
      const skippedLabel = kind === 'archive'
        ? 'outcomeSkippedArchive'
        : kind === 'unarchive' ? 'outcomeSkippedUnarchive' : 'outcomeSkippedDelete'
      const failedNames = outcome.failed.slice(0, 3).map(item => titleOfId(item.sessionId)).join(t('listSeparator'))
      const failedMore = failedCount > 3 ? t('moreNames', { n: failedCount - 3 }) : ''
      const hasProblem = failedCount > 0 || warnings.length > 0
      const severity = hasProblem ? 'isWarning' : 'isSuccess'
      const title = succeededCount > 0
        ? (failedCount > 0 ? partialText : successText)
        : noneText
      const lines = []
      if (succeededCount > 0 && failedCount > 0) lines.push(successText)
      if (failedCount > 0) {
        lines.push(t(skippedLabel, {
          n: failedCount,
          reasons: reasons || t('outcomeReasonOther', { n: failedCount }),
        }))
        if (failedNames) lines.push(t('outcomeFailedNames', { names: `${failedNames}${failedMore}` }))
      }
      if (warnings.length > 0) lines.push(t('outcomeWarnings', { n: warnings.length }))
      return h('div', {
        className: `dsm-outcome ${severity}`,
        role: failedCount > 0 ? 'alert' : 'status',
        'aria-live': 'polite',
      },
        h('span', { className: 'dsm-outcomeIcon', 'aria-hidden': true },
          hasProblem ? h(WarningIcon) : h(CheckCircleIcon),
        ),
        h('div', { className: 'dsm-outcomeBody' },
          h('div', { className: 'dsm-outcomeTitle' }, title),
          lines.map((line, index) => h('div', { className: 'dsm-outcomeText', key: index }, line)),
        ),
        h('button', {
          type: 'button', className: 'dsm-outcomeClose', 'aria-label': t('outcomeDismiss'),
          title: t('outcomeDismiss'), onClick: onDismiss,
        }, h(CloseIcon)),
      )
    }

    function EmptyState({ art, title, desc, actionLabel, onAction }) {
      return h('div', { className: 'dsm-empty' },
        art ? h(EmptyArchiveArt) : null,
        h('div', { className: 'dsm-emptyTitle' }, title),
        h('div', { className: 'dsm-emptyDesc' }, desc),
        actionLabel ? h('div', { className: 'dsm-emptyAction' },
          h('button', { type: 'button', className: 'dsm-btn', onClick: onAction }, actionLabel),
        ) : null,
      )
    }

    function SessionManagerPage(props) {
      const {
        t, useSessions, useWorkspaces, deleteController, archiveSession, unarchiveSession,
      } = props
      const rawSessions = useSessions(selectIdentity)
      const workspaces = useWorkspaces(selectIdentity)
      const [filter, setFilter] = useState('all')
      const [query, setQuery] = useState('')
      const [selected, setSelected] = useState(() => new Set())
      const [outcome, setOutcome] = useState(null)
      const [actionBusy, setActionBusy] = useState(null)
      const searchInputRef = useRef(null)
      const deleteButtonRef = useRef(null)
      const searchId = useId()
      const resultsId = useId()

      const rows = useMemo(() => {
        const archived = new Set(workspaces.archivedSessionIds)
        const workspaceBySession = new Map()
        for (const workspace of workspaces.items) {
          for (const sessionId of workspace.sessionIds) {
            if (!workspaceBySession.has(sessionId)) workspaceBySession.set(sessionId, workspace)
          }
        }
        const result = []
        for (const id of rawSessions.ids) {
          const summary = rawSessions.byId[id]
          if (summary === undefined) continue
          if (summary.origin === 'subagent' || summary.origin === 'side') continue
          const workspace = workspaceBySession.get(id)
          const title = titleOf(summary, t('untitled'))
          const cwd = typeof summary.cwd === 'string' && summary.cwd !== '' ? summary.cwd : null
          result.push({
            id,
            title,
            cwd,
            workspaceTitle: workspace?.title || t('ungrouped'),
            archived: archived.has(id),
            archiveLabel: archived.has(id) ? t('archived') : t('active'),
            running: summary.running === true,
            runningLabel: t('running'),
            blank: summary.blank === true,
            blankLabel: t('blank'),
            updatedAt: summary.updatedAt,
            updatedLabel: t('updatedUnavailable'),
            searchText: `${title}\n${id}\n${summary.title ?? ''}\n${cwd ?? ''}\n${workspace?.title ?? ''}`.toLocaleLowerCase(),
            selectLabel: t('selectRow', { title }),
          })
        }
        return result
      }, [rawSessions, workspaces, t])

      useEffect(() => {
        const existing = new Set(rows.map(row => row.id))
        setSelected(previous => {
          let changed = false
          for (const id of previous) {
            if (!existing.has(id)) { changed = true; break }
          }
          if (!changed) return previous
          const next = new Set(previous)
          for (const id of [...next]) if (!existing.has(id)) next.delete(id)
          return next
        })
      }, [rows])

      const archivedCount = useMemo(() => rows.reduce((count, row) => count + (row.archived ? 1 : 0), 0), [rows])
      const activeCount = rows.length - archivedCount
      const search = query.trim().toLocaleLowerCase()
      const filteredRows = useMemo(() => rows.filter(row => {
        if (filter === 'archived' && !row.archived) return false
        if (filter === 'active' && row.archived) return false
        return search === '' || row.searchText.includes(search)
      }), [rows, filter, search])

      const visibleSelectedCount = filteredRows.reduce((count, row) => count + (selected.has(row.id) ? 1 : 0), 0)
      const allVisibleSelected = filteredRows.length > 0 && visibleSelectedCount === filteredRows.length
      const someVisibleSelected = visibleSelectedCount > 0 && !allVisibleSelected
      const rowById = useMemo(() => new Map(rows.map(row => [row.id, row])), [rows])
      const selectedRows = useMemo(() => rows.filter(row => selected.has(row.id)), [rows, selected])
      const selectedArchivable = useMemo(() => selectedRows.filter(row => !row.archived), [selectedRows])
      const selectedRestorable = useMemo(() => selectedRows.filter(row => row.archived), [selectedRows])

      const selectAllVisible = useCallback(() => {
        const ids = filteredRows.map(row => row.id)
        setSelected(previous => {
          const next = new Set(previous)
          for (const id of ids) next.add(id)
          return next
        })
      }, [filteredRows])

      const clearVisible = useCallback(() => {
        const ids = filteredRows.map(row => row.id)
        setSelected(previous => {
          const next = new Set(previous)
          for (const id of ids) next.delete(id)
          return next
        })
      }, [filteredRows])

      const toggleAllVisible = useCallback(() => {
        if (allVisibleSelected) clearVisible()
        else selectAllVisible()
      }, [allVisibleSelected, clearVisible, selectAllVisible])

      const invertVisible = useCallback(() => {
        const ids = filteredRows.map(row => row.id)
        setSelected(previous => {
          const next = new Set(previous)
          for (const id of ids) {
            if (next.has(id)) next.delete(id)
            else next.add(id)
          }
          return next
        })
      }, [filteredRows])

      const clearSelection = useCallback(() => { setSelected(new Set()) }, [])
      const toggleRow = useCallback((id) => {
        setSelected(previous => {
          const next = new Set(previous)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        })
      }, [])

      const requestDelete = useCallback(() => {
        const chosen = selectedRows.map(row => ({
          id: row.id, title: row.title, archived: row.archived, running: row.running, blank: row.blank,
        }))
        if (chosen.length === 0) return
        deleteController.open(chosen, settled => {
          const deletedIds = new Set(settled.deleted.map(item => item.sessionId))
          const hasRemainingSelection = chosen.some(item => !deletedIds.has(item.id))
          setSelected(previous => {
            let changed = false
            for (const id of deletedIds) if (previous.has(id)) { changed = true; break }
            if (!changed) return previous
            const next = new Set(previous)
            for (const id of deletedIds) next.delete(id)
            return next
          })
          setOutcome({
            kind: 'delete',
            succeeded: settled.deleted.map(item => item.sessionId),
            failed: settled.failed,
            warnings: settled.warnings,
          })
          if (!hasRemainingSelection) {
            window.setTimeout(() => {
              const active = document.activeElement
              if (active === null || active === document.body) searchInputRef.current?.focus()
            }, 0)
          }
        })
      }, [selectedRows, deleteController])

      const runArchiveAction = useCallback(async kind => {
        if (actionBusy !== null) return
        const targets = kind === 'archive' ? selectedArchivable : selectedRestorable
        if (targets.length === 0) return
        setActionBusy(kind)
        const succeeded = []
        const failed = []
        for (const row of targets) {
          try {
            if (kind === 'archive') await archiveSession(row.id)
            else await unarchiveSession(row.id)
            succeeded.push(row.id)
          } catch (error) {
            failed.push({ sessionId: row.id, code: archiveFailureCode(error) })
          }
        }
        const succeededIds = new Set(succeeded)
        setSelected(previous => {
          let changed = false
          for (const id of succeededIds) if (previous.has(id)) { changed = true; break }
          if (!changed) return previous
          const next = new Set(previous)
          for (const id of succeededIds) next.delete(id)
          return next
        })
        setOutcome({ kind, succeeded, failed, warnings: [] })
        setActionBusy(null)
      }, [actionBusy, selectedArchivable, selectedRestorable, archiveSession, unarchiveSession])

      const titleOfId = useCallback(id => rowById.get(id)?.title ?? shortSessionId(id), [rowById])
      const filteredCount = filteredRows.length
      const hasActiveFilters = filter !== 'all' || query !== ''
      const isPending = rawSessions.phase === 'pending'

      const filters = [
        { id: 'all', label: t('filterAll'), count: rows.length },
        { id: 'active', label: t('filterActive'), count: activeCount },
        { id: 'archived', label: t('filterArchived'), count: archivedCount },
      ]

      let empty = null
      if (!isPending && filteredRows.length === 0) {
        if (rows.length === 0) {
          empty = h(EmptyState, {
            art: true, title: t('emptyNoneTitle'), desc: t('emptyNoneDesc'), actionLabel: null, onAction: null,
          })
        } else if (filter === 'archived' && query === '') {
          empty = h(EmptyState, {
            art: true, title: t('emptyFilterArchivedTitle'), desc: t('emptyFilterArchivedDesc'),
            actionLabel: t('viewAll'), onAction: () => setFilter('all'),
          })
        } else if (filter === 'active' && query === '') {
          empty = h(EmptyState, {
            art: true, title: t('emptyFilterActiveTitle'), desc: t('emptyFilterActiveDesc'),
            actionLabel: t('viewArchived'), onAction: () => setFilter('archived'),
          })
        } else if (search !== '') {
          empty = h(EmptyState, {
            art: true, title: t('emptySearchTitle'), desc: t('emptySearchDesc'),
            actionLabel: t('clearFilters'), onAction: () => { setQuery(''); setFilter('all'); searchInputRef.current?.focus() },
          })
        } else {
          empty = h(EmptyState, {
            art: true, title: t('emptyFilterActiveTitle'), desc: t('emptyFilterActiveDesc'),
            actionLabel: t('viewAll'), onAction: () => setFilter('all'),
          })
        }
      }

      const listContent = isPending
        ? h(Skeleton, { t })
        : empty !== null
          ? empty
          : h('ul', { className: 'dsm-rows', 'aria-label': t('listLabel') },
            filteredRows.map(row => h(SessionRow, {
              key: row.id, row, selected: selected.has(row.id), onToggle: () => toggleRow(row.id),
            })),
          )

      return h(React.Fragment, null,
        h('style', null, styleText()),
        h('div', { className: 'dsm-page' },
          h('div', { className: 'dsm-inner' },
            h('header', { className: 'dsm-header' },
              h('div', { className: 'dsm-heading' },
                h('h1', { className: 'dsm-title' }, t('title')),
                h('p', { className: 'dsm-intro' }, t('intro')),
              ),
              h('div', { className: 'dsm-headMark' }, t('totalTitle', { n: rows.length })),
            ),
            h('div', { className: 'dsm-toolbar' },
              h('div', { className: 'dsm-filters', role: 'group', 'aria-label': t('filterLabel') },
                filters.map(item => h('button', {
                  key: item.id, type: 'button', className: 'dsm-filter',
                  'aria-pressed': filter === item.id ? 'true' : 'false',
                  onClick: () => setFilter(item.id),
                },
                  h('span', null, item.label),
                  h('span', { className: 'dsm-filterCount' }, item.count),
                )),
              ),
              h('div', { className: 'dsm-search', role: 'search' },
                h('label', { className: 'dsm-searchIcon', htmlFor: searchId, 'aria-label': t('searchLabel') }, h(SearchIcon)),
                h('input', {
                  ref: searchInputRef, id: searchId, type: 'text', inputMode: 'search',
                  className: 'dsm-searchInput', value: query, autoComplete: 'off', spellCheck: false,
                  'aria-label': t('searchLabel'), placeholder: t('searchPlaceholder'),
                  'aria-controls': resultsId,
                  onChange: event => setQuery(event.target.value),
                  onKeyDown: event => {
                    if (event.key === 'Escape' && query !== '') {
                      event.preventDefault()
                      setQuery('')
                    }
                  },
                }),
                query !== '' ? h('button', {
                  type: 'button', className: 'dsm-clearSearch',
                  'aria-label': t('clearSearch'), title: t('clearSearch'),
                  onClick: () => { setQuery(''); searchInputRef.current?.focus() },
                }, h(CloseIcon)) : null,
              ),
            ),
            outcome !== null ? h(OutcomeBanner, {
              outcome, t, onDismiss: () => setOutcome(null), titleOfId,
            }) : null,
            h('div', { className: 'dsm-actions' },
              h('div', { className: 'dsm-selection', 'aria-live': 'polite' },
                selected.size > 0
                  ? [
                    h('span', { key: 'count', className: 'dsm-selectionCount' }, t('selectedCount', { n: selected.size })),
                    selected.size !== visibleSelectedCount
                      ? h('span', { key: 'detail', className: 'dsm-selectionDetail' }, t('selectedHidden', { n: visibleSelectedCount }))
                      : h('span', { key: 'detail', className: 'dsm-selectionDetail' }, t('selectedInView')),
                  ]
                  : h('span', { className: 'dsm-selectionNone' }, t('selectionEmpty')),
              ),
              h('div', { className: 'dsm-actionGroup', 'aria-busy': actionBusy !== null ? 'true' : 'false' },
                h('button', {
                  type: 'button', className: 'dsm-btn', disabled: filteredCount === 0 || actionBusy !== null,
                  onClick: selectAllVisible, title: t('selectAllResults'),
                }, t('selectAll')),
                h('button', {
                  type: 'button', className: 'dsm-btn', disabled: filteredCount === 0 || actionBusy !== null,
                  onClick: invertVisible, title: t('invertTitle'),
                }, t('invert')),
                h('button', {
                  type: 'button', className: 'dsm-btn dsm-btnQuiet', disabled: selected.size === 0 || actionBusy !== null,
                  onClick: clearSelection,
                }, t('clearSelection')),
                h('button', {
                  type: 'button', className: 'dsm-btn',
                  disabled: selectedArchivable.length === 0 || actionBusy !== null,
                  onClick: () => { void runArchiveAction('archive') }, title: t('archiveTitle'),
                }, h(ArchiveIcon, { size: 14 }),
                  actionBusy === 'archive'
                    ? t('archiving')
                    : t('archiveSelectedCount', { n: selectedArchivable.length })),
                h('button', {
                  type: 'button', className: 'dsm-btn',
                  disabled: selectedRestorable.length === 0 || actionBusy !== null,
                  onClick: () => { void runArchiveAction('unarchive') }, title: t('unarchiveTitle'),
                }, h(UnarchiveIcon, { size: 14 }),
                  actionBusy === 'unarchive'
                    ? t('unarchiving')
                    : t('unarchiveSelectedCount', { n: selectedRestorable.length })),
                h('button', {
                  ref: deleteButtonRef, type: 'button', className: 'dsm-btn dsm-btnDanger',
                  disabled: selected.size === 0 || actionBusy !== null, 'aria-haspopup': 'dialog',
                  onClick: requestDelete, title: t('deleteSelected'),
                }, h(TrashIcon), t('deleteSelectedCount', { n: selected.size })),
              ),
            ),
            h('section', { id: resultsId, className: 'dsm-list', 'aria-label': t('listLabel'), 'aria-busy': isPending },
              isPending ? null : h('div', { className: 'dsm-listHead', 'aria-hidden': filteredRows.length === 0 ? 'true' : undefined },
                h('div', { className: 'dsm-headCheck' },
                  filteredRows.length > 0 ? h(CheckControl, {
                    checked: allVisibleSelected, mixed: someVisibleSelected,
                    label: t(allVisibleSelected ? 'deselectAllRows' : 'selectAllRows', { n: filteredRows.length }),
                    onToggle: toggleAllVisible,
                  }) : null,
                ),
                h('div', { className: 'dsm-headCell' }, t('columnSession')),
                h('div', { className: 'dsm-headMeta' },
                  h('span', { className: 'dsm-headCell' }, t('columnWorkspace')),
                  h('span', { className: 'dsm-headCell' }, t('columnState')),
                  h('span', { className: 'dsm-headCell' }, t('columnUpdated')),
                ),
              ),
              listContent,
            ),
            h('p', { className: 'dsm-footnote' }, t('footnote')),
          ),
        ),
      )
    }

    function DeleteDialog({ t, deleteController }) {
      const state = useSyncExternalStore(deleteController.store.subscribe, deleteController.store.get)
      const dialogRef = useRef(null)
      const cancelRef = useRef(null)
      const previousFocusRef = useRef(null)
      const titleId = useId()
      const descId = useId()
      const listId = useId()

      // Save focus when opening, move it to the safe action, trap Tab, close on
      // Escape only while idle, and restore the opener when the dialog closes.
      useEffect(() => {
        if (!state.open) return undefined
        previousFocusRef.current = document.activeElement
        const focusTimer = window.setTimeout(() => { cancelRef.current?.focus() }, 0)
        const onKeyDown = event => {
          const current = deleteController.store.get()
          if (!current.open) return
          if (event.key === 'Escape') {
            if (!current.busy) {
              event.preventDefault()
              event.stopPropagation()
              deleteController.dismiss()
            }
            return
          }
          if (event.key !== 'Tab') return
          const dialog = dialogRef.current
          if (dialog === null) return
          const focusable = [...dialog.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          )].filter(element => element.getAttribute('aria-disabled') !== 'true')
          if (focusable.length === 0) {
            event.preventDefault()
            dialog.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          window.clearTimeout(focusTimer)
          document.removeEventListener('keydown', onKeyDown, true)
          const previous = previousFocusRef.current
          previousFocusRef.current = null
          if (previous && typeof previous.focus === 'function' && previous.isConnected) {
            window.setTimeout(() => { try { previous.focus() } catch {} }, 0)
          }
        }
      }, [state.open, deleteController])

      if (!state.open) return null

      const items = state.items
      const archivedCount = items.reduce((count, item) => count + (item.archived ? 1 : 0), 0)
      const runningCount = items.reduce((count, item) => count + (item.running ? 1 : 0), 0)
      const activeCount = items.length - archivedCount
      const preview = items.slice(0, 6)
      const remaining = items.length - preview.length
      const busy = state.busy
      const maybeDismiss = event => {
        if (busy) return
        if (event.target === event.currentTarget) deleteController.dismiss()
      }

      return h(React.Fragment, null,
        h('style', null, styleText()),
        h('div', { className: 'dsm-dialogLayer', onClick: maybeDismiss },
          h('div', { className: 'dsm-dialogMask', 'aria-hidden': true, onClick: maybeDismiss }),
          h('div', {
            ref: dialogRef, className: 'dsm-dialog', role: 'dialog', 'aria-modal': 'true',
            'aria-labelledby': titleId, 'aria-describedby': descId, 'aria-busy': busy ? 'true' : 'false',
            tabIndex: -1,
          },
            h('div', { className: 'dsm-dialogHead' },
              h('span', { className: 'dsm-dialogMark', 'aria-hidden': true }, h(TrashIcon, { size: 17 })),
              h('div', null,
                h('h2', { id: titleId, className: 'dsm-dialogTitle' },
                  items.length === 1 ? t('dialogTitleOne') : t('dialogTitleMany', { n: items.length }),
                ),
                h('p', { className: 'dsm-dialogSub' }, t('dialogSub', { n: items.length })),
              ),
            ),
            h('p', { id: descId, className: 'dsm-dialogDesc' }, t('dialogDesc')),
            h('div', { className: 'dsm-dialogSummary' },
              archivedCount > 0 ? h('span', { className: 'dsm-dialogChip' }, t('dialogSummaryArchived', { n: archivedCount })) : null,
              activeCount > 0 ? h('span', { className: 'dsm-dialogChip' }, t('dialogSummaryActive', { n: activeCount })) : null,
              runningCount > 0 ? h('span', { className: 'dsm-dialogChip isRunning' }, t('dialogSummaryRunning', { n: runningCount })) : null,
            ),
            h('ul', { className: 'dsm-dialogList', id: listId, 'aria-label': t('dialogListLabel') },
              preview.map(item => h('li', { key: item.id, className: 'dsm-dialogItem' },
                h('span', { className: 'dsm-dialogItemTitle', title: item.title }, item.title),
                h('span', { className: 'dsm-tags' },
                  item.archived ? h('span', { className: 'dsm-tag dsm-tagArchived' }, t('archived')) : null,
                  item.running ? h('span', { className: 'dsm-tag dsm-tagRunning' },
                    h('span', { className: 'dsm-runningDot', 'aria-hidden': true }),
                    t('running'),
                  ) : null,
                ),
              )),
            ),
            remaining > 0 ? h('p', { className: 'dsm-dialogMore' }, t('dialogMore', { n: remaining })) : null,
            runningCount > 0 ? h('div', { className: 'dsm-dialogWarning' },
              h(WarningIcon),
              h('span', null, t('dialogRunningWarning', { n: runningCount })),
            ) : null,
            state.error !== null ? h('div', { className: 'dsm-dialogError', role: 'alert' },
              h(WarningIcon),
              h('span', null, state.error === 'aborted' ? t('dialogErrorAborted') : t('dialogErrorGeneric')),
            ) : null,
            h('div', { className: 'dsm-dialogFooter' },
              h('button', {
                ref: cancelRef, type: 'button', className: 'dsm-btn',
                'aria-disabled': busy ? 'true' : undefined,
                onClick: () => { if (!busy) deleteController.dismiss() },
              }, t('dialogCancel')),
              h('button', {
                type: 'button', className: 'dsm-btn dsm-btnDangerSolid',
                'aria-disabled': busy ? 'true' : undefined,
                onClick: () => { void deleteController.confirm() },
              }, busy ? t('dialogDeleting') : (items.length === 1 ? t('dialogConfirmOne') : t('dialogConfirmMany', { n: items.length }))),
            ),
          ),
        ),
      )
    }

    function selectIdentity(value) { return value }

    return {
      inject: ['slots', 'locale', 'uiWorkspace'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'session-manager: dictionaries')
        const deleteController = createDeleteController()
        ctx.effect(() => () => { deleteController.dispose() }, 'session-manager: delete controller')
        const archiveSession = sessionId => ctx.uiWorkspace.archiveSession(sessionId)
        const unarchiveSession = sessionId => ctx.uiWorkspace.unarchiveSession(sessionId)

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          label: () => t('panel'),
          locale: NS,
        }, function SidebarPanelIcon() {
          return h(ArchiveIcon, { size: 16 })
        }))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ deleteController, archiveSession, unarchiveSession }),
        }, SessionManagerPage))

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'session-manager-delete-dialog',
          locale: NS,
          inject: () => ({ deleteController }),
        }, DeleteDialog))
      },
    }
  },
})
