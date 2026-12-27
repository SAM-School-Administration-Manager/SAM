import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Alert } from '../../components/ui/Alert'
import { TextField } from '../../components/ui/TextField'
import { SiteBlockRenderer } from '../../components/site/SiteBlockRenderer'
import {
  BLOCK_FIELDS,
  BLOCK_TYPE_LABELS,
  DEFAULT_BLOCK_CONFIGS,
  SITE_BLOCK_TYPES,
  cleanBlockConfig,
  validateBlockFields,
} from '../../components/site/blockSchema'
import { ApiError, apiDownload, apiFetch, errorDetails } from '../../lib/api'
import { useToast } from '../../components/ui/Toast'
import { publicSiteUrl } from '../../lib/host'
import { buildSuggestedSlug, sanitizeSlugInput } from '../../lib/slug'
import type {
  SchoolDetail,
  SiteBlock,
  SiteBlockConfig,
  SiteBlockType,
  SitePage,
  SitePageDetailResponse,
} from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { DomainsTab } from './website/DomainsTab'
import { ThemeTab } from './website/ThemeTab'
import { BlockConfigEditor } from './website/BlockConfigEditor'

type DraftBlock = SiteBlock & { isNew?: boolean }
type PageFormState = {
  title: string
  slug: string
  seoTitle: string
  seoDescription: string
  isHome: boolean
}
type PageDraftSnapshot = {
  draftBlocks: DraftBlock[]
  originalBlocks: SiteBlock[]
  deletedIds: string[]
  selectedBlockId: string | null
  pageForm: PageFormState
  dirty: boolean
}
type TabKey = 'pages' | 'theme' | 'domains'
type ViewMode = 'editor' | 'desktop' | 'mobile'

const buttonClass =
  'inline-flex h-10 items-center justify-center gap-sm rounded-full bg-primary px-md font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60'

const secondaryButtonClass =
  'inline-flex h-10 items-center justify-center gap-sm rounded-full border border-outline-variant bg-surface px-md font-label text-label-md text-primary transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60'

function StatusBadge({ status }: { status: 'DRAFT' | 'PUBLISHED' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-sm py-[2px] font-mono text-[11px] ${
        status === 'PUBLISHED'
          ? 'border-success/30 bg-success/10 text-success'
          : 'border-outline-variant bg-surface-container text-on-surface-variant'
      }`}
    >
      {status}
    </span>
  )
}

function SortableBlockRow({
  block,
  index,
  total,
  selected,
  onSelect,
  onMove,
  onToggleVisible,
  onDuplicate,
  onDelete,
}: {
  block: DraftBlock
  index: number
  total: number
  selected: boolean
  onSelect: () => void
  onMove: (direction: -1 | 1) => void
  onToggleVisible: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: block.id,
  })
  const label = BLOCK_TYPE_LABELS[block.type]
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-sm rounded-xl border p-md transition-colors ${
        selected
          ? 'border-primary bg-surface-container-low shadow-sm shadow-primary/10'
          : 'border-outline-variant/80 bg-surface'
      } ${isDragging ? 'opacity-90 shadow-lg' : ''}`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Drag ${label} block`}
        title="Drag to reorder"
        className="cursor-grab rounded-lg p-xs text-on-surface-variant hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:cursor-grabbing"
      >
        <svg viewBox="0 0 20 20" width="18" height="18" fill="currentColor" aria-hidden="true">
          <circle cx="7" cy="5" r="1.5" />
          <circle cx="13" cy="5" r="1.5" />
          <circle cx="7" cy="10" r="1.5" />
          <circle cx="13" cy="10" r="1.5" />
          <circle cx="7" cy="15" r="1.5" />
          <circle cx="13" cy="15" r="1.5" />
        </svg>
      </button>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className="flex min-w-0 flex-1 items-center gap-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="font-mono text-mono-sm text-on-surface-variant">{index + 1}</span>
        <span className="truncate font-label text-label-md text-on-surface">{label}</span>
        {block.isNew && (
          <span className="rounded-full bg-secondary/20 px-xs font-mono text-[10px] text-on-surface">
            NEW
          </span>
        )}
        {!block.visible && (
          <span className="rounded-full bg-surface-container px-xs font-mono text-[10px] text-on-surface-variant">
            HIDDEN
          </span>
        )}
      </button>
      <div className="flex shrink-0 items-center gap-xs">
        <button
          type="button"
          disabled={index === 0}
          aria-label={`Move ${label} block up`}
          onClick={() => onMove(-1)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-outline-variant text-on-surface-variant hover:bg-surface-container-low disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          ↑
        </button>
        <button
          type="button"
          disabled={index === total - 1}
          aria-label={`Move ${label} block down`}
          onClick={() => onMove(1)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-outline-variant text-on-surface-variant hover:bg-surface-container-low disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          ↓
        </button>
        <button
          type="button"
          aria-label={block.visible ? `Hide ${label} block` : `Show ${label} block`}
          onClick={onToggleVisible}
          className="rounded-lg border border-outline-variant px-sm py-xs font-label text-label-sm text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {block.visible ? 'Hide' : 'Show'}
        </button>
        <button
          type="button"
          aria-label={`Duplicate ${label} block`}
          onClick={onDuplicate}
          className="rounded-lg border border-outline-variant px-sm py-xs font-label text-label-sm text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Duplicate
        </button>
        <button
          type="button"
          aria-label={`Delete ${label} block`}
          onClick={onDelete}
          className="rounded-lg border border-error/30 px-sm py-xs font-label text-label-sm text-error hover:bg-error/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Delete
        </button>
      </div>
    </li>
  )
}

function PagesAndBlocksTab({
  schoolId,
  schoolSlug,
  draftCache,
}: {
  schoolId: string
  schoolSlug: string
  draftCache: Map<string, PageDraftSnapshot>
}) {
  const queryClient = useQueryClient()
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null)
  const [draftBlocks, setDraftBlocks] = useState<DraftBlock[]>([])
  const [originalBlocks, setOriginalBlocks] = useState<SiteBlock[]>([])
  const [deletedIds, setDeletedIds] = useState<string[]>([])
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('editor')
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [newSlug, setNewSlug] = useState('')
  const [newIsHome, setNewIsHome] = useState(false)
  const [pageForm, setPageForm] = useState<PageFormState>({
    title: '',
    slug: '',
    seoTitle: '',
    seoDescription: '',
    isHome: false,
  })
  const tempId = useRef(0)
  const loadedPageIdRef = useRef<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const pagesQuery = useQuery<{ pages: SitePage[] }>({
    queryKey: ['site-pages', schoolId],
    queryFn: () => apiFetch<{ pages: SitePage[] }>(`/schools/${schoolId}/site/pages`),
  })

  const detailQuery = useQuery<SitePageDetailResponse>({
    queryKey: ['site-page', schoolId, selectedPageId],
    queryFn: () =>
      apiFetch<SitePageDetailResponse>(`/schools/${schoolId}/site/pages/${selectedPageId}`),
    enabled: Boolean(selectedPageId),
  })

  const schoolQuery = useQuery<SchoolDetail>({
    queryKey: ['school', schoolId],
    queryFn: () => apiFetch<SchoolDetail>(`/schools/${schoolId}`),
    enabled: viewMode !== 'editor',
  })

  useEffect(() => {
    if (!pagesQuery.data || selectedPageId) return
    const first = pagesQuery.data.pages[0]
    if (first) setSelectedPageId(first.id)
  }, [pagesQuery.data, selectedPageId])

  useEffect(() => {
    if (!detailQuery.data) return
    const { page, blocks } = detailQuery.data
    // Never overwrite local draft edits for the page currently being edited on background refetches.
    if (loadedPageIdRef.current === page.id) return
    loadedPageIdRef.current = page.id

    const cached = draftCache.get(page.id)
    if (cached?.dirty) {
      setDraftBlocks(cached.draftBlocks)
      setOriginalBlocks(cached.originalBlocks)
      setDeletedIds(cached.deletedIds)
      setSelectedBlockId(cached.selectedBlockId)
      setPageForm(cached.pageForm)
      setDirty(true)
      return
    }

    draftCache.delete(page.id)
    setDraftBlocks(blocks)
    setOriginalBlocks(blocks)
    setDeletedIds([])
    setDirty(false)
    setSelectedBlockId((current) =>
      blocks.some((block) => block.id === current) ? current : (blocks[0]?.id ?? null),
    )
    setPageForm({
      title: page.title,
      slug: page.slug,
      seoTitle: page.seoTitle ?? '',
      seoDescription: page.seoDescription ?? '',
      isHome: page.isHome,
    })
  }, [detailQuery.data, draftCache])

  useEffect(() => {
    const pageId = loadedPageIdRef.current
    if (!pageId) return
    if (!dirty) {
      draftCache.delete(pageId)
      return
    }
    draftCache.set(pageId, {
      draftBlocks,
      originalBlocks,
      deletedIds,
      selectedBlockId,
      pageForm,
      dirty,
    })
  }, [
    draftBlocks,
    originalBlocks,
    deletedIds,
    selectedBlockId,
    pageForm,
    dirty,
    draftCache,
  ])

  // Prevent dropping a file outside a dropzone from navigating the browser away from the editor.
  useEffect(() => {
    const preventFileNavigation = (event: Event) => event.preventDefault()
    window.addEventListener('dragover', preventFileNavigation)
    window.addEventListener('drop', preventFileNavigation)
    return () => {
      window.removeEventListener('dragover', preventFileNavigation)
      window.removeEventListener('drop', preventFileNavigation)
    }
  }, [])

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  const selectedPage = pagesQuery.data?.pages.find((page) => page.id === selectedPageId) ?? null
  const selectedBlock = draftBlocks.find((block) => block.id === selectedBlockId) ?? null

  const createPageMutation = useMutation({
    mutationFn: (input: { title: string; slug?: string; isHome?: boolean }) =>
      apiFetch<SitePage>(`/schools/${schoolId}/site/pages`, { method: 'POST', body: input }),
    onSuccess: (page) => {
      setNewTitle('')
      setNewSlug('')
      setNewIsHome(false)
      setError(null)
      setNotice(`Created page “${page.title}”.`)
      void queryClient.invalidateQueries({ queryKey: ['site-pages', schoolId] })
      loadedPageIdRef.current = null
      setSelectedPageId(page.id)
    },
  })

  const updatePageMutation = useMutation({
    mutationFn: (input: Record<string, unknown>) =>
      apiFetch<SitePage>(`/schools/${schoolId}/site/pages/${selectedPageId}`, {
        method: 'PATCH',
        body: input,
      }),
    onSuccess: () => {
      setError(null)
      setNotice('Page settings saved.')
      void queryClient.invalidateQueries({ queryKey: ['site-pages', schoolId] })
      void queryClient.invalidateQueries({ queryKey: ['site-page', schoolId, selectedPageId] })
    },
  })

  const deletePageMutation = useMutation({
    mutationFn: (pageId: string) =>
      apiFetch<undefined>(`/schools/${schoolId}/site/pages/${pageId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setError(null)
      setNotice('Page deleted.')
      setSelectedPageId(null)
      setDraftBlocks([])
      setOriginalBlocks([])
      void queryClient.invalidateQueries({ queryKey: ['site-pages', schoolId] })
    },
  })

  function selectPage(id: string) {
    const currentPageId = loadedPageIdRef.current
    if (currentPageId && currentPageId !== id && dirty) {
      draftCache.set(currentPageId, {
        draftBlocks,
        originalBlocks,
        deletedIds,
        selectedBlockId,
        pageForm,
        dirty: true,
      })
    }

    setSelectedPageId(id)
    setNotice(null)
    setError(null)

    const cached = draftCache.get(id)
    if (cached?.dirty) {
      loadedPageIdRef.current = id
      setDraftBlocks(cached.draftBlocks)
      setOriginalBlocks(cached.originalBlocks)
      setDeletedIds(cached.deletedIds)
      setSelectedBlockId(cached.selectedBlockId)
      setPageForm(cached.pageForm)
      setDirty(true)
      return
    }

    loadedPageIdRef.current = null
    setDraftBlocks([])
    setOriginalBlocks([])
    setDeletedIds([])
    setSelectedBlockId(null)
    setDirty(false)
  }

  function addBlock(type: SiteBlockType) {
    tempId.current += 1
    const id = `new-${tempId.current}`
    const created: DraftBlock = {
      id,
      pageId: selectedPageId ?? '',
      type,
      order: draftBlocks.length,
      config: { ...DEFAULT_BLOCK_CONFIGS[type] },
      visible: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isNew: true,
    }
    setDraftBlocks((current) => [...current, created])
    setSelectedBlockId(id)
    setDirty(true)
    setNotice(null)
    setError(null)
  }

  function updateBlockConfig(blockId: string, config: SiteBlockConfig) {
    setDraftBlocks((current) =>
      current.map((block) => (block.id === blockId ? { ...block, config } : block)),
    )
    setDirty(true)
  }

  function moveBlock(index: number, direction: -1 | 1) {
    const target = index + direction
    setDraftBlocks((current) =>
      target >= 0 && target < current.length ? arrayMove(current, index, target) : current,
    )
    setDirty(true)
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    setDraftBlocks((current) => {
      const oldIndex = current.findIndex((block) => block.id === active.id)
      const newIndex = current.findIndex((block) => block.id === over.id)
      return oldIndex < 0 || newIndex < 0 ? current : arrayMove(current, oldIndex, newIndex)
    })
    setDirty(true)
  }

  function toggleVisible(blockId: string) {
    setDraftBlocks((current) =>
      current.map((block) =>
        block.id === blockId ? { ...block, visible: !block.visible } : block,
      ),
    )
    setDirty(true)
  }

  function duplicateBlock(blockId: string) {
    const index = draftBlocks.findIndex((block) => block.id === blockId)
    if (index < 0) return
    const source = draftBlocks[index]!
    tempId.current += 1
    const copy: DraftBlock = {
      ...source,
      id: `new-${tempId.current}`,
      config: JSON.parse(JSON.stringify(source.config)) as SiteBlockConfig,
      isNew: true,
    }
    setDraftBlocks((current) => [
      ...current.slice(0, index + 1),
      copy,
      ...current.slice(index + 1),
    ])
    setSelectedBlockId(copy.id)
    setDirty(true)
  }

  function removeBlock(blockId: string) {
    const block = draftBlocks.find((item) => item.id === blockId)
    if (!block) return
    setDraftBlocks((current) => current.filter((item) => item.id !== blockId))
    if (!block.isNew) setDeletedIds((current) => [...current, block.id])
    if (selectedBlockId === blockId) setSelectedBlockId(null)
    setDirty(true)
  }

  function validateDraft(): boolean {
    for (const block of draftBlocks) {
      const issues = validateBlockFields(block.type, cleanBlockConfig(block.type, block.config))
      if (issues.length > 0) {
        setError(`${BLOCK_TYPE_LABELS[block.type]} block: ${issues.join(' ')}`)
        return false
      }
    }
    return true
  }

  async function persistDraft(): Promise<boolean> {
    if (!selectedPageId || !validateDraft()) return false
    setError(null)
    setNotice(null)
    try {
      const pageId = selectedPageId
      for (const id of deletedIds) {
        await apiFetch<undefined>(`/schools/${schoolId}/site/blocks/${id}`, { method: 'DELETE' })
      }

      const originalById = new Map(originalBlocks.map((block) => [block.id, block]))
      for (const block of draftBlocks) {
        if (block.isNew) continue
        const original = originalById.get(block.id)
        if (!original) continue
        const payload: { config?: SiteBlockConfig; visible?: boolean } = {}
        if (JSON.stringify(block.config) !== JSON.stringify(original.config)) {
          payload.config = cleanBlockConfig(block.type, block.config)
        }
        if (block.visible !== original.visible) payload.visible = block.visible
        if (Object.keys(payload).length > 0) {
          await apiFetch<SiteBlock>(`/schools/${schoolId}/site/blocks/${block.id}`, {
            method: 'PATCH',
            body: payload,
          })
        }
      }

      const idMap = new Map<string, string>()
      const createdByTempId = new Map<string, SiteBlock>()
      for (const block of draftBlocks) {
        if (!block.isNew) continue
        const created = await apiFetch<SiteBlock>(`/schools/${schoolId}/site/pages/${pageId}/blocks`, {
          method: 'POST',
          body: {
            type: block.type,
            config: cleanBlockConfig(block.type, block.config),
            visible: block.visible,
          },
        })
        idMap.set(block.id, created.id)
        createdByTempId.set(block.id, created)
      }

      const finalIds = draftBlocks.map((block) => idMap.get(block.id) ?? block.id)
      if (finalIds.length > 0) {
        await apiFetch<{ blocks: SiteBlock[] }>(`/schools/${schoolId}/site/pages/${pageId}/reorder`, {
          method: 'POST',
          body: { blockIds: finalIds },
        })
      }

      // Commit saved state locally with real server IDs so subsequent saves update rather than duplicate.
      const byId = new Map<string, SiteBlock>()
      for (const block of draftBlocks) {
        const created = createdByTempId.get(block.id)
        if (created) {
          byId.set(created.id, created)
          continue
        }
        const original = originalById.get(block.id)
        if (original) {
          byId.set(original.id, {
            ...original,
            config: cleanBlockConfig(block.type, block.config),
            visible: block.visible,
          })
        }
      }
      const committed = finalIds
        .map((id) => byId.get(id))
        .filter((block): block is SiteBlock => Boolean(block))
      setDraftBlocks(committed)
      setOriginalBlocks(committed)
      setDeletedIds([])
      setDirty(false)
      setSelectedBlockId((current) => (current ? (idMap.get(current) ?? current) : current))

      await queryClient.invalidateQueries({ queryKey: ['site-pages', schoolId] })
      await queryClient.invalidateQueries({ queryKey: ['site-page', schoolId, pageId] })
      return true
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not save your changes. Try again.')
      return false
    }
  }

  async function handleSaveDraft() {
    setNotice(null)
    const saved = await persistDraft()
    if (saved) {
      setDirty(false)
      setDeletedIds([])
      setNotice('Draft saved.')
    }
  }

  async function handlePublish() {
    setNotice(null)
    if (dirty) {
      const saved = await persistDraft()
      if (!saved) return
    }
    if (!selectedPageId) return
    try {
      await apiFetch<SitePage>(`/schools/${schoolId}/site/pages/${selectedPageId}`, {
        method: 'PATCH',
        body: { status: 'PUBLISHED' },
      })
      setDirty(false)
      setDeletedIds([])
      setNotice('Page published.')
      await queryClient.invalidateQueries({ queryKey: ['site-pages', schoolId] })
      await queryClient.invalidateQueries({ queryKey: ['site-page', schoolId, selectedPageId] })
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not publish the page. Try again.')
    }
  }

  async function handleUnpublish() {
    setError(null)
    setNotice(null)
    try {
      await apiFetch<SitePage>(`/schools/${schoolId}/site/pages/${selectedPageId}`, {
        method: 'PATCH',
        body: { status: 'DRAFT' },
      })
      setNotice('Page unpublished.')
      await queryClient.invalidateQueries({ queryKey: ['site-pages', schoolId] })
      await queryClient.invalidateQueries({ queryKey: ['site-page', schoolId, selectedPageId] })
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not unpublish the page.')
    }
  }

  const previewTheme = {
    '--color-primary': schoolQuery.data?.settings.primaryColor || '#181E4B',
    '--color-secondary': schoolQuery.data?.settings.secondaryColor || '#F1A501',
  } as CSSProperties
  const visibleBlocks = draftBlocks.filter((block) => block.visible)

  return (
    <div className="flex flex-col gap-lg">
      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <div className="grid grid-cols-1 gap-lg lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-md">
          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-md shadow-sm shadow-primary/5">
            <h2 className="font-title text-title-md text-on-surface">Pages</h2>
            {pagesQuery.isPending ? (
              <p className="mt-md font-body text-body-sm text-on-surface-variant">
                Loading pages…
              </p>
            ) : pagesQuery.isError ? (
              <p className="mt-md font-body text-body-sm text-error">
                Could not load pages. Refresh to try again.
              </p>
            ) : (
              <ul className="mt-md flex flex-col gap-xs">
                {pagesQuery.data?.pages.map((page) => (
                  <li key={page.id}>
                    <button
                      type="button"
                      onClick={() => selectPage(page.id)}
                      aria-current={page.id === selectedPageId ? 'page' : undefined}
                      className={`flex w-full flex-col items-start gap-xs rounded-xl border px-md py-sm text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        page.id === selectedPageId
                          ? 'border-primary bg-surface-container-low'
                          : 'border-outline-variant/70 hover:bg-surface-container-low/70'
                      }`}
                    >
                      <span className="flex w-full items-center justify-between gap-xs">
                        <span className="truncate font-label text-label-md text-on-surface">
                          {page.title}
                        </span>
                        {page.isHome && (
                          <span className="rounded-full bg-secondary/20 px-xs font-mono text-[10px] text-on-surface">
                            HOME
                          </span>
                        )}
                      </span>
                      <span className="flex w-full items-center justify-between gap-xs font-mono text-mono-sm text-on-surface-variant">
                        <span>/{page.slug}</span>
                        <StatusBadge status={page.status} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-outline-variant/70 bg-surface p-md shadow-sm shadow-primary/5">
            <h3 className="font-title text-title-md text-on-surface">Add page</h3>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                setError(null)
                createPageMutation.mutate({
                  title: newTitle.trim(),
                  ...(newSlug.trim() ? { slug: sanitizeSlugInput(newSlug.trim()) } : {}),
                  isHome: newIsHome,
                })
              }}
              className="mt-md flex flex-col gap-sm"
              noValidate
            >
              <TextField
                id="new-page-title"
                label="Page title"
                value={newTitle}
                onChange={(event) => {
                  const value = event.target.value
                  setNewTitle(value)
                  if (!newSlug) setNewSlug(buildSuggestedSlug(value))
                }}
              />
              <TextField
                id="new-page-slug"
                label="URL slug"
                value={newSlug}
                onChange={(event) => setNewSlug(sanitizeSlugInput(event.target.value))}
                hint="Optional — generated from the title when blank."
                error={errorDetails(createPageMutation.error).find((d) => d.path === 'slug')?.message}
              />
              <label className="flex items-center gap-sm font-body text-body-sm text-on-surface">
                <input
                  type="checkbox"
                  checked={newIsHome}
                  onChange={(event) => setNewIsHome(event.target.checked)}
                  className="h-4 w-4 rounded-sm border-outline-variant text-primary focus:ring-primary"
                />
                Set as home page
              </label>
              <button
                type="submit"
                disabled={createPageMutation.isPending}
                className={secondaryButtonClass}
              >
                {createPageMutation.isPending ? 'Creating…' : 'Create page'}
              </button>
            </form>
          </section>
        </div>

        <div className="flex flex-col gap-md">
          {!selectedPage ? (
            <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg">
              <p className="font-body text-body-md text-on-surface-variant">
                Select or create a page to start building your school website.
              </p>
            </section>
          ) : (
            <>
              <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
                <div className="flex flex-wrap items-start justify-between gap-md">
                  <div>
                    <div className="flex items-center gap-sm">
                      <h2 className="font-headline text-headline-sm text-on-surface">
                        {selectedPage.title}
                      </h2>
                      <StatusBadge status={selectedPage.status} />
                      {dirty && (
                        <span
                          role="status"
                          className="rounded-full bg-secondary/20 px-sm py-[2px] font-mono text-[11px] text-on-surface"
                        >
                          Unsaved changes
                        </span>
                      )}
                    </div>
                    <p className="mt-xs font-mono text-mono-sm text-on-surface-variant">
                      {publicSiteUrl(schoolSlug, selectedPage.isHome ? '/' : `/${selectedPage.slug}`)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-sm">
                    <a
                      href={publicSiteUrl(
                        schoolSlug,
                        selectedPage.isHome ? '/' : `/${selectedPage.slug}`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={secondaryButtonClass}
                    >
                      View public site
                    </a>
                    <button
                      type="button"
                      disabled={!dirty}
                      onClick={() => void handleSaveDraft()}
                      className={secondaryButtonClass}
                    >
                      Save draft
                    </button>
                    {selectedPage.status === 'PUBLISHED' ? (
                      <button
                        type="button"
                        onClick={() => void handleUnpublish()}
                        className={secondaryButtonClass}
                      >
                        Unpublish
                      </button>
                    ) : (
                      <button type="button" onClick={() => void handlePublish()} className={buttonClass}>
                        Publish
                      </button>
                    )}
                  </div>
                </div>

                <details className="mt-lg rounded-xl border border-outline-variant/80 bg-surface-container-low p-md">
                  <summary className="cursor-pointer font-label text-label-md text-on-surface">
                    Page settings & SEO
                  </summary>
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      setError(null)
                      updatePageMutation.mutate({
                        title: pageForm.title.trim(),
                        slug: sanitizeSlugInput(pageForm.slug.trim()),
                        seoTitle: pageForm.seoTitle.trim() || null,
                        seoDescription: pageForm.seoDescription.trim() || null,
                        isHome: pageForm.isHome,
                      })
                    }}
                    className="mt-md grid grid-cols-1 gap-md md:grid-cols-2"
                    noValidate
                  >
                    <TextField
                      id="page-title"
                      label="Page title"
                      value={pageForm.title}
                      onChange={(event) => setPageForm({ ...pageForm, title: event.target.value })}
                    />
                    <TextField
                      id="page-slug"
                      label="URL slug"
                      value={pageForm.slug}
                      onChange={(event) =>
                        setPageForm({ ...pageForm, slug: sanitizeSlugInput(event.target.value) })
                      }
                    />
                    <TextField
                      id="page-seo-title"
                      label="SEO title"
                      value={pageForm.seoTitle}
                      onChange={(event) => setPageForm({ ...pageForm, seoTitle: event.target.value })}
                    />
                    <TextField
                      id="page-seo-description"
                      label="SEO description"
                      value={pageForm.seoDescription}
                      onChange={(event) =>
                        setPageForm({ ...pageForm, seoDescription: event.target.value })
                      }
                    />
                    <label className="flex items-center gap-sm font-body text-body-sm text-on-surface md:col-span-2">
                      <input
                        type="checkbox"
                        checked={pageForm.isHome}
                        onChange={(event) =>
                          setPageForm({ ...pageForm, isHome: event.target.checked })
                        }
                        className="h-4 w-4 rounded-sm border-outline-variant text-primary focus:ring-primary"
                      />
                      Home page
                    </label>
                    <div className="flex flex-wrap items-center gap-sm md:col-span-2">
                      <button
                        type="submit"
                        disabled={updatePageMutation.isPending}
                        className={buttonClass}
                      >
                        Save page settings
                      </button>
                      {!selectedPage.isHome && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!window.confirm(`Delete “${selectedPage.title}”?`)) return
                            deletePageMutation.mutate(selectedPage.id)
                          }}
                          className="inline-flex h-10 items-center rounded-full px-md font-label text-label-md text-error hover:bg-error/5"
                        >
                          Delete page
                        </button>
                      )}
                    </div>
                  </form>
                </details>
              </section>

              <div className="flex flex-wrap items-center justify-between gap-sm">
                <div
                  role="group"
                  aria-label="Preview mode"
                  className="inline-flex rounded-full border border-outline-variant bg-surface-container-low p-xs"
                >
                  {(
                    [
                      ['editor', 'Editor'],
                      ['desktop', 'Desktop preview'],
                      ['mobile', 'Mobile preview'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={viewMode === mode}
                      onClick={() => setViewMode(mode)}
                      className={`rounded-full px-md py-xs font-label text-label-sm transition-colors ${
                        viewMode === mode
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:text-primary'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="font-body text-body-sm text-on-surface-variant">
                  {draftBlocks.length} block{draftBlocks.length === 1 ? '' : 's'} ·{' '}
                  {visibleBlocks.length} visible
                </span>
              </div>

              {viewMode === 'editor' ? (
                <div className="grid grid-cols-1 gap-lg xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
                  <div className="flex flex-col gap-lg">
                    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
                      <h3 className="font-title text-title-md text-on-surface">Block library</h3>
                      <p className="mt-xs font-body text-body-sm text-on-surface-variant">
                        Add a block to the page, then select it to edit its content.
                      </p>
                      <div className="mt-md flex flex-wrap gap-xs">
                        {SITE_BLOCK_TYPES.map((type) => (
                          <button
                            key={type}
                            type="button"
                            onClick={() => addBlock(type)}
                            className="rounded-full border border-outline-variant bg-surface-container-low px-md py-xs font-label text-label-sm text-on-surface transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            + {BLOCK_TYPE_LABELS[type]}
                          </button>
                        ))}
                      </div>
                    </section>

                    <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
                      <h3 className="font-title text-title-md text-on-surface">Page blocks</h3>
                      {detailQuery.isPending ? (
                        <p className="mt-md font-body text-body-sm text-on-surface-variant">
                          Loading blocks…
                        </p>
                      ) : draftBlocks.length === 0 ? (
                        <p className="mt-md rounded-xl border border-dashed border-outline-variant bg-surface-container-low p-lg font-body text-body-sm text-on-surface-variant">
                          No blocks yet. Add one from the library above.
                        </p>
                      ) : (
                        <DndContext
                          sensors={sensors}
                          collisionDetection={closestCenter}
                          onDragEnd={handleDragEnd}
                        >
                          <SortableContext
                            items={draftBlocks.map((block) => block.id)}
                            strategy={verticalListSortingStrategy}
                          >
                            <ul className="mt-md flex flex-col gap-sm">
                              {draftBlocks.map((block, index) => (
                                <SortableBlockRow
                                  key={block.id}
                                  block={block}
                                  index={index}
                                  total={draftBlocks.length}
                                  selected={block.id === selectedBlockId}
                                  onSelect={() => setSelectedBlockId(block.id)}
                                  onMove={(direction) => moveBlock(index, direction)}
                                  onToggleVisible={() => toggleVisible(block.id)}
                                  onDuplicate={() => duplicateBlock(block.id)}
                                  onDelete={() => removeBlock(block.id)}
                                />
                              ))}
                            </ul>
                          </SortableContext>
                        </DndContext>
                      )}
                    </section>
                  </div>

                  <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5 xl:sticky xl:top-lg xl:self-start">
                    <h3 className="font-title text-title-md text-on-surface">Block properties</h3>
                    {!selectedBlock ? (
                      <p className="mt-md font-body text-body-sm text-on-surface-variant">
                        Select a block to edit its content.
                      </p>
                    ) : (
                      <div className="mt-md flex flex-col gap-md">
                        <div className="flex items-center justify-between gap-sm rounded-xl bg-surface-container-low p-md">
                          <span className="font-label text-label-md text-on-surface">
                            {BLOCK_TYPE_LABELS[selectedBlock.type]}
                          </span>
                          <label className="flex items-center gap-xs font-body text-body-sm text-on-surface">
                            <input
                              type="checkbox"
                              checked={selectedBlock.visible}
                              onChange={() => toggleVisible(selectedBlock.id)}
                              className="h-4 w-4 rounded-sm border-outline-variant text-primary focus:ring-primary"
                            />
                            Visible
                          </label>
                        </div>
                        <p className="font-body text-body-sm text-on-surface-variant">
                          {BLOCK_FIELDS[selectedBlock.type].length} configurable fields · URLs accept
                          https links, site paths like /admissions, mailto: or tel:.
                        </p>
                        <BlockConfigEditor
                          idPrefix={selectedBlock.id}
                          type={selectedBlock.type}
                          config={selectedBlock.config}
                          onChange={(config) => updateBlockConfig(selectedBlock.id, config)}
                        />
                      </div>
                    )}
                  </section>
                </div>
              ) : (
                <section
                  style={previewTheme}
                  className={`rounded-2xl border border-outline-variant/70 bg-surface shadow-sm shadow-primary/5 ${
                    viewMode === 'mobile' ? 'mx-auto w-full max-w-sm overflow-hidden' : 'w-full'
                  }`}
                >
                  <div className="border-b border-outline-variant/70 bg-surface-container-low px-md py-sm">
                    <p className="font-label text-label-sm uppercase text-on-surface-variant">
                      {viewMode === 'mobile' ? 'Mobile preview' : 'Desktop preview'} (includes
                      unsaved edits)
                    </p>
                  </div>
                  {visibleBlocks.length === 0 ? (
                    <p className="p-lg font-body text-body-sm text-on-surface-variant">
                      No visible blocks to preview.
                    </p>
                  ) : (
                    visibleBlocks.map((block) => (
                      <SiteBlockRenderer
                        key={block.id}
                        block={block}
                        schoolSlug={schoolSlug}
                        schoolName={schoolQuery.data?.name}
                        announcements={[]}
                      />
                    ))
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export function WebsitePage() {
  const { activeSchool } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState<TabKey>('pages')
  const [exporting, setExporting] = useState(false)
  const [pageDraftCache] = useState(() => new Map<string, PageDraftSnapshot>())

  if (!activeSchool) return null
  const schoolId = activeSchool.id

  async function handleExportSite() {
    setExporting(true)
    try {
      await apiDownload(`/schools/${schoolId}/site/export`, 'site-export.json')
      toast.success('Site export downloaded.')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not export site.')
    } finally {
      setExporting(false)
    }
  }

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'pages', label: 'Pages & blocks' },
    { key: 'theme', label: 'Theme' },
    { key: 'domains', label: 'Domains' },
  ]

  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-start justify-between gap-md">
        <div>
          <h1 className="font-headline text-headline-sm text-on-surface">School website</h1>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Build your public pages, style your school brand and connect your domain.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleExportSite()}
          disabled={exporting}
          className={secondaryButtonClass}
        >
          {exporting ? 'Exporting…' : 'Export site JSON'}
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Website settings"
        className="inline-flex w-fit rounded-full border border-outline-variant bg-surface-container-low p-xs"
      >
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            onClick={() => setTab(item.key)}
            className={`rounded-full px-lg py-sm font-label text-label-md transition-colors ${
              tab === item.key
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-primary'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'pages' ? (
          <PagesAndBlocksTab
            schoolId={activeSchool.id}
            schoolSlug={activeSchool.slug}
            draftCache={pageDraftCache}
          />
        ) : tab === 'theme' ? (
          <ThemeTab schoolId={activeSchool.id} />
        ) : (
          <DomainsTab schoolId={activeSchool.id} />
        )}
      </div>
    </div>
  )
}
