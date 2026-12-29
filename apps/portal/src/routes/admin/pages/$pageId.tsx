import { HOME_SLUG, pagePath } from '@usstm/content/slugs'
import {
  Link,
  createFileRoute,
  notFound,
  useBlocker,
  useNavigate,
  useRouter,
} from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { PageFiles } from '../../../components/page-files'
import {
  PagePlacementFields,
  fieldClass,
  navigationLabels,
} from '../../../components/page-placement'
import { PreviewFrame } from '../../../components/page-preview'
import { Button } from '../../../components/ui/button'
import { formattingExamples } from '../../../features/pages/formatting-help'
import {
  deletePageAction,
  getPageForEditing,
  getPageRevisionAction,
  previewPageAction,
  restorePageRevisionAction,
  savePageAction,
  setPagePublishedAction,
} from '../../../features/pages/page-actions'
import { insertTag } from '../../../features/pages/insert'
import type {
  EditablePage,
  PageFailure,
  PageFields,
  PageResult,
  PreviewFields,
} from '../../../features/pages/pages'
import type { PreviewResult } from '../../../features/pages/preview'

export const Route = createFileRoute('/admin/pages/$pageId')({
  component: EditPageRoute,
  loader: async ({ params }) => {
    const data = await getPageForEditing({ data: params })
    if (!data) throw notFound()
    return data
  },
})

type Revision = NonNullable<Awaited<ReturnType<typeof getPageRevisionAction>>>

const torontoTime = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'America/Toronto',
})
const formatTime = (value: string) => torontoTime.format(new Date(value))

function fieldsOf(page: EditablePage): PageFields {
  const { slug, title, description, body, navigation, navigationOrder } = page
  return { slug, title, description, body, navigation, navigationOrder }
}

function EditPageRoute() {
  const { pageId } = Route.useParams()
  // A different Page starts with fresh state.
  return <EditPage key={pageId} />
}

function EditPage() {
  const { page: loaded, revisions } = Route.useLoaderData()
  const router = useRouter()
  const navigate = useNavigate()
  const savePage = useServerFn(savePageAction)
  const setPublished = useServerFn(setPagePublishedAction)
  const restoreRevision = useServerFn(restorePageRevisionAction)
  const deletePage = useServerFn(deletePageAction)
  const getRevision = useServerFn(getPageRevisionAction)
  const previewPage = useServerFn(previewPageAction)

  // Kept apart from the loader, which may run again while there are unsaved
  // changes. `saved.updatedAt` is what every change is checked against.
  const [saved, setSaved] = useState(loaded)
  const [fields, setFields] = useState(() => fieldsOf(loaded))
  const [failure, setFailure] = useState<PageFailure>()
  const [viewing, setViewing] = useState<Revision>()
  const [busy, setBusy] = useState(false)
  // Kept apart from saving, which must work whatever these are doing.
  const [preview, setPreview] = useState<{
    of: PreviewFields
    result?: PreviewResult
  }>()
  const [uploading, setUploading] = useState(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const bodyUsed = useRef(false)
  const previewRef = useRef<HTMLElement>(null)
  const failureRef = useRef<HTMLDivElement>(null)
  const deleted = useRef(false)

  const dirty = Object.entries(fieldsOf(saved)).some(
    ([name, value]) => fields[name as keyof PageFields] !== value,
  )
  useBlocker({
    shouldBlockFn: () =>
      dirty &&
      !deleted.current &&
      !window.confirm('Leave without saving your changes?'),
    enableBeforeUnload: () => dirty && !deleted.current,
  })
  useEffect(() => failureRef.current?.focus(), [failure])

  function set<TName extends keyof PageFields>(
    name: TName,
    value: PageFields[TName],
  ) {
    setFields((current) => ({ ...current, [name]: value }))
  }

  // At the cursor, or at the end if the body has not been clicked into.
  function insert(tag: string, ownLine: boolean) {
    const textarea = bodyRef.current!
    const at = bodyUsed.current
      ? textarea.selectionStart
      : textarea.value.length
    const next = insertTag(textarea.value, at, tag, ownLine)
    set('body', next.body)
    bodyUsed.current = true
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(next.cursor, next.cursor)
    })
  }

  async function showPreview() {
    const { slug, title, description, body } = fields
    const of = { slug, title, description, body }
    setPreview({ of })
    requestAnimationFrame(() => previewRef.current?.focus())
    let result: PreviewResult
    try {
      result = await previewPage({ data: of })
    } catch {
      result = {
        ok: false,
        message: 'Unable to preview the page. You can still save.',
      }
    }
    // Not if it was closed while loading.
    setPreview((current) => current && { of, result })
  }

  const loadingPreview = preview !== undefined && !preview.result
  const stale =
    preview?.result &&
    Object.entries(preview.of).some(
      ([name, value]) => fields[name as keyof PreviewFields] !== value,
    )

  async function run(operation: () => Promise<void>) {
    setBusy(true)
    setFailure(undefined)
    try {
      await operation()
    } catch {
      setFailure({ ok: false, message: 'Something went wrong. Try again.' })
    } finally {
      setBusy(false)
    }
  }

  async function apply(result: PageResult, success: string) {
    if (!result.ok) return setFailure(result)
    setSaved(result.page)
    setFields(fieldsOf(result.page))
    setViewing(undefined)
    toast.success(success)
    await router.invalidate()
  }

  const token = { pageId: saved.id, updatedAt: saved.updatedAt }

  const save = (event: React.FormEvent) => {
    event.preventDefault()
    void run(async () =>
      apply(
        await savePage({ data: { ...token, ...fields } }),
        saved.published
          ? 'Saved. The live website has changed.'
          : 'Saved. The page is not published.',
      ),
    )
  }

  const publish = (published: boolean) =>
    run(async () =>
      apply(
        await setPublished({ data: { ...token, published } }),
        published ? 'Page published.' : 'Page unpublished.',
      ),
    )

  const restore = (revisionId: string) => {
    if (
      !window.confirm(
        `Restore this revision?${dirty ? ' Your unsaved changes will be lost.' : ''}${saved.published ? ' The live website will change.' : ''}`,
      )
    )
      return
    void run(async () =>
      apply(
        await restoreRevision({ data: { ...token, revisionId } }),
        'Revision restored.',
      ),
    )
  }

  const view = (revisionId: string) =>
    run(async () => {
      const revision = await getRevision({
        data: { pageId: saved.id, revisionId },
      })
      setViewing(revision ?? undefined)
    })

  const remove = () => {
    if (
      !window.confirm(
        `Delete “${saved.title}”? Its revision history is deleted too. This cannot be undone.`,
      )
    )
      return
    void run(async () => {
      const result = await deletePage({ data: token })
      if (!result.ok) return setFailure(result)
      deleted.current = true
      toast.success('Page deleted.')
      // Otherwise the list briefly shows the deleted page from its cache.
      router.clearCache()
      await navigate({ to: '/admin/pages' })
    })
  }

  const isHome = saved.slug === HOME_SLUG

  const revisionTimes = new Map(
    revisions.map((revision) => [revision.id, revision.createdAt]),
  )

  return (
    <>
      <div>
        <Link className="text-sm text-primary underline" to="/admin/pages">
          All pages
        </Link>
        <h2 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight mt-2">
          {saved.title}
        </h2>
        <p className="text-base text-muted-foreground mt-1" role="status">
          {pagePath(saved.slug)} ·{' '}
          {saved.published ? 'Published' : 'Unpublished'}
          {dirty ? ' · Unsaved changes' : ''}
        </p>
        {saved.published ? (
          <p className="mt-2 text-sm font-medium">
            This page is published. Saving changes the live website.
          </p>
        ) : null}
      </div>

      {failure ? (
        <div
          className="rounded-lg border border-destructive p-4 text-sm"
          ref={failureRef}
          role="alert"
          tabIndex={-1}
        >
          <p className="font-medium text-destructive">{failure.message}</p>
          <ContentErrors errors={failure.errors} />
          {failure.message.startsWith('Someone else') ? (
            <Button
              className="mt-3"
              onClick={() => window.location.reload()}
              type="button"
              variant="outline"
            >
              Load latest version
            </Button>
          ) : null}
        </div>
      ) : null}

      <form className="flex flex-col gap-4" onSubmit={save}>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Title
          <input
            className={fieldClass}
            maxLength={120}
            onChange={(event) => set('title', event.target.value)}
            required
            value={fields.title}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Address
          <input
            aria-describedby="address-help"
            className={fieldClass}
            maxLength={80}
            onChange={(event) => set('slug', event.target.value)}
            readOnly={saved.builtIn}
            required
            value={isHome ? '/' : fields.slug}
          />
          <span
            className="text-xs font-normal text-muted-foreground"
            id="address-help"
          >
            {saved.builtIn
              ? 'This is a built-in page. Its address cannot change, and it cannot be unpublished or deleted.'
              : 'Changing the address breaks existing links to this page.'}
          </span>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Description
          <input
            className={fieldClass}
            maxLength={300}
            onChange={(event) => set('description', event.target.value)}
            required
            value={fields.description}
          />
        </label>
        {isHome ? (
          <p className="text-sm text-muted-foreground">
            The home page is not in the navigation. The website’s logo links to
            it.
          </p>
        ) : (
          <PagePlacementFields
            navigation={fields.navigation}
            navigationOrder={fields.navigationOrder}
            onNavigation={(value) => set('navigation', value)}
            onNavigationOrder={(value) => set('navigationOrder', value)}
          />
        )}
        <label className="flex flex-col gap-1 text-sm font-medium">
          Body
          <textarea
            className={`${fieldClass} min-h-96 font-mono font-normal`}
            onChange={(event) => set('body', event.target.value)}
            onFocus={() => (bodyUsed.current = true)}
            ref={bodyRef}
            spellCheck
            value={fields.body}
          />
        </label>
        <PageFiles onBusy={setUploading} onInsert={insert} />
        <div className="flex flex-wrap items-center gap-3">
          {/* An upload that finished during a save would be lost. */}
          <Button disabled={busy || uploading} type="submit">
            {saved.published ? 'Save and update website' : 'Save'}
          </Button>
          <Button
            disabled={loadingPreview || uploading}
            onClick={() => void showPreview()}
            type="button"
            variant="outline"
          >
            Preview
          </Button>
          {saved.builtIn ? null : (
            <Button
              aria-describedby={dirty ? 'save-first' : undefined}
              disabled={busy || dirty}
              onClick={() => publish(!saved.published)}
              type="button"
              variant="outline"
            >
              {saved.published ? 'Unpublish' : 'Publish'}
            </Button>
          )}
          {saved.builtIn || saved.published ? null : (
            <Button
              disabled={busy}
              onClick={remove}
              type="button"
              variant="destructive"
            >
              Delete page
            </Button>
          )}
          {dirty && !saved.builtIn ? (
            <span className="text-sm text-muted-foreground" id="save-first">
              Save your changes before{' '}
              {saved.published ? 'unpublishing' : 'publishing'}.
            </span>
          ) : null}
        </div>
      </form>

      {preview ? (
        <section
          aria-labelledby="preview"
          className="flex scroll-mt-20 flex-col gap-3 rounded-md focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-ring"
          ref={previewRef}
          tabIndex={-1}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xl font-semibold" id="preview">
              Preview
            </h3>
            <span className="flex gap-2">
              {stale ? (
                <Button
                  onClick={() => void showPreview()}
                  size="sm"
                  type="button"
                >
                  Update preview
                </Button>
              ) : null}
              <Button
                onClick={() => setPreview(undefined)}
                size="sm"
                type="button"
                variant="outline"
              >
                Close preview
              </Button>
            </span>
          </div>
          <p className="text-sm text-muted-foreground" role="status">
            {loadingPreview
              ? 'Loading preview…'
              : stale
                ? 'You have changed the page since this preview.'
                : preview.result?.ok
                  ? 'This is your unsaved page on the website. Links and forms do not work here.'
                  : null}
          </p>
          {preview.result?.ok === false ? (
            <div
              className="rounded-lg border border-destructive p-4 text-sm"
              role="alert"
            >
              <p className="font-medium text-destructive">
                {preview.result.message}
              </p>
              <ContentErrors errors={preview.result.errors} />
            </div>
          ) : null}
          {preview.result?.ok ? (
            <PreviewFrame
              html={preview.result.html}
              title={`Preview of ${preview.of.title}`}
            />
          ) : null}
        </section>
      ) : null}

      <details className="bg-card border border-border rounded-xl p-4">
        <summary className="cursor-pointer text-sm font-medium">
          Formatting help
        </summary>
        <p className="mt-3 text-sm text-muted-foreground">
          Write Markdown. Put each tag on its own line. Links start with
          https://, mailto:, tel:, /, or #. HTML is shown as text.
        </p>
        <dl className="mt-3 flex flex-col gap-4">
          {formattingExamples.map(({ name, note, example }) => (
            <div key={name}>
              <dt className="text-sm font-medium">{name}</dt>
              <dd className="text-sm text-muted-foreground">
                {note}
                <pre className="mt-1 select-all whitespace-pre-wrap break-all rounded-md bg-secondary p-3 text-xs text-foreground">
                  {example}
                </pre>
              </dd>
            </div>
          ))}
        </dl>
      </details>

      <section aria-labelledby="history" className="flex flex-col gap-3">
        <h3 className="text-xl font-semibold" id="history">
          Revision history
        </h3>
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {revisions.map((revision) => (
            <li
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
              key={revision.id}
            >
              <span>
                {formatTime(revision.createdAt)} · {revision.authorEmail} ·{' '}
                {revision.published ? 'Published' : 'Unpublished'}
                {revision.restoredFromId
                  ? ` · Restored from ${formatTime(revisionTimes.get(revision.restoredFromId) ?? revision.createdAt)}`
                  : ''}
              </span>
              <span className="flex gap-2">
                <Button
                  aria-label={`View revision from ${formatTime(revision.createdAt)}`}
                  disabled={busy}
                  onClick={() => view(revision.id)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  View
                </Button>
                <Button
                  aria-label={`Restore revision from ${formatTime(revision.createdAt)}`}
                  disabled={busy}
                  onClick={() => restore(revision.id)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Restore
                </Button>
              </span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          Restoring brings back the title, description, body, and navigation.
          The address and published state stay as they are.
        </p>
        {viewing ? (
          <div
            aria-live="polite"
            className="rounded-xl border border-border bg-card p-4 text-sm"
          >
            <h4 className="font-semibold">
              Revision from {formatTime(viewing.createdAt)}
            </h4>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="font-medium">Title</dt>
              <dd>{viewing.title}</dd>
              <dt className="font-medium">Address</dt>
              <dd>{pagePath(viewing.slug)}</dd>
              <dt className="font-medium">Description</dt>
              <dd>{viewing.description}</dd>
              <dt className="font-medium">Navigation</dt>
              <dd>
                {navigationLabels[viewing.navigation]},{' '}
                {viewing.navigationOrder}
              </dd>
            </dl>
            <pre className="mt-3 whitespace-pre-wrap break-all rounded-md bg-secondary p-3 text-xs">
              {viewing.body || '(empty)'}
            </pre>
            <Button
              className="mt-3"
              onClick={() => setViewing(undefined)}
              size="sm"
              type="button"
              variant="outline"
            >
              Close
            </Button>
          </div>
        ) : null}
      </section>
    </>
  )
}

function ContentErrors({ errors }: { errors: PageFailure['errors'] }) {
  return errors ? (
    <ul className="mt-2 list-disc pl-5">
      {errors.map((error) => (
        <li key={`${error.line}:${error.message}`}>
          Line {error.line}: {error.message}
        </li>
      ))}
    </ul>
  ) : null
}
