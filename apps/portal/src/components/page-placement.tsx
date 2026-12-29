import type { PageNavigation } from '../features/pages/pages'

export const navigationLabels: Record<PageNavigation, string> = {
  hidden: 'Hidden',
  top_level: 'Top level',
  about: 'Under About',
}

export const fieldClass =
  'flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60 read-only:opacity-60'

export function PagePlacementFields({
  navigation,
  navigationOrder,
  onNavigation,
  onNavigationOrder,
}: {
  navigation: PageNavigation
  navigationOrder: number
  onNavigation: (value: PageNavigation) => void
  onNavigationOrder: (value: number) => void
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Navigation
        <select
          className={fieldClass}
          onChange={(event) =>
            onNavigation(event.target.value as PageNavigation)
          }
          value={navigation}
        >
          {Object.entries(navigationLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Order in navigation
        <input
          className={fieldClass}
          max={9999}
          min={0}
          onChange={(event) => onNavigationOrder(Number(event.target.value))}
          required
          step={1}
          type="number"
          value={navigationOrder}
        />
      </label>
    </div>
  )
}
