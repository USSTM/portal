import { pagePath } from '@usstm/content/slugs'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { useState } from 'react'
import { toast } from 'sonner'

import {
  PagePlacementFields,
  fieldClass,
  navigationLabels,
} from '../../../components/page-placement'
import { Button } from '../../../components/ui/button'
import {
  createPageAction,
  getPages,
} from '../../../features/pages/page-actions'
import type { PageNavigation } from '../../../features/pages/pages'

export const Route = createFileRoute('/admin/pages/')({
  component: Pages,
  loader: () => getPages(),
})

function Pages() {
  const pages = Route.useLoaderData()
  const navigate = useNavigate()
  const createPage = useServerFn(createPageAction)
  const [navigation, setNavigation] = useState<PageNavigation>('hidden')
  const [navigationOrder, setNavigationOrder] = useState(0)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError(undefined)
    try {
      const result = await createPage({
        data: {
          title: String(form.get('title')),
          slug: String(form.get('slug')),
          description: String(form.get('description')),
          body: '',
          navigation,
          navigationOrder,
        },
      })
      if (!result.ok) return setError(result.message)
      toast.success('Page created. It is not published yet.')
      await navigate({
        to: '/admin/pages/$pageId',
        params: { pageId: result.page.id },
      })
    } catch {
      setError('Unable to create the page. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div>
        <h2 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight">
          Pages
        </h2>
        <p className="text-base text-muted-foreground mt-1">
          The pages of the USSTM website.
        </p>
      </div>

      <details className="bg-card border border-border rounded-xl shadow-sm p-4">
        <summary className="cursor-pointer text-sm font-medium">
          Create a page
        </summary>
        <form className="mt-4 flex flex-col gap-4" onSubmit={create}>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Title
            <input
              className={fieldClass}
              maxLength={120}
              name="title"
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Address
            <input
              aria-describedby="address-help"
              className={fieldClass}
              maxLength={80}
              name="slug"
              required
            />
            <span
              className="text-xs font-normal text-muted-foreground"
              id="address-help"
            >
              Lowercase letters, digits, and single hyphens. For example,
              orientation appears at /orientation.
            </span>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Description
            <input
              className={fieldClass}
              maxLength={300}
              name="description"
              required
            />
          </label>
          <PagePlacementFields
            navigation={navigation}
            navigationOrder={navigationOrder}
            onNavigation={setNavigation}
            onNavigationOrder={setNavigationOrder}
          />
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <Button className="self-start" disabled={busy} type="submit">
            Create page
          </Button>
        </form>
      </details>

      <div className="bg-card border border-border rounded-xl shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[600px] text-sm">
          <thead className="bg-secondary border-b border-border">
            <tr>
              {['Title', 'Address', 'State', 'Navigation'].map((heading) => (
                <th
                  className="px-6 py-4 text-xs font-medium text-muted-foreground uppercase tracking-wider"
                  key={heading}
                  scope="col"
                >
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pages.map((page) => (
              <tr key={page.id}>
                <td className="px-6 py-4 font-medium">
                  <Link
                    className="text-primary underline"
                    params={{ pageId: page.id }}
                    to="/admin/pages/$pageId"
                  >
                    {page.title}
                  </Link>
                </td>
                <td className="px-6 py-4">{pagePath(page.slug)}</td>
                <td className="px-6 py-4">
                  {page.published ? 'Published' : 'Unpublished'}
                </td>
                <td className="px-6 py-4">
                  {page.navigation === 'hidden'
                    ? navigationLabels.hidden
                    : `${navigationLabels[page.navigation]}, ${page.navigationOrder}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
