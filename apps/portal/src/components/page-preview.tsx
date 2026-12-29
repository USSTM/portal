import { useEffect, useRef, useState } from 'react'

import { Button } from './ui/button'

/** The widths the website is shown at, before shrinking to fit the editor. */
const WIDTHS = { Phone: 390, Desktop: 1280 }
type Width = keyof typeof WIDTHS

/**
 * The preview the website rendered. The frame has an empty sandbox: no
 * scripts, no forms, no popups, and no access to the Portal.
 */
export function PreviewFrame({ html, title }: { html: string; title: string }) {
  const [width, setWidth] = useState<Width>('Desktop')
  const [available, setAvailable] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (window.innerWidth < 768) setWidth('Phone')
    const observer = new ResizeObserver(([entry]) =>
      setAvailable(entry.contentRect.width),
    )
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  const frame = WIDTHS[width]
  const scale = available ? Math.min(1, available / frame) : 1
  const height = 640

  return (
    <div className="flex flex-col gap-3">
      <div aria-label="Preview width" className="flex gap-2" role="group">
        {(Object.keys(WIDTHS) as Array<Width>).map((value) => (
          <Button
            aria-pressed={width === value}
            key={value}
            onClick={() => setWidth(value)}
            size="sm"
            type="button"
            variant={width === value ? 'default' : 'outline'}
          >
            {value}
          </Button>
        ))}
      </div>
      <div className="w-full overflow-hidden" ref={box}>
        <div
          className="mx-auto overflow-hidden rounded-md border border-border"
          style={{ width: frame * scale, height }}
        >
          <iframe
            className="origin-top-left border-0 bg-white"
            sandbox=""
            srcDoc={html}
            style={{
              width: frame,
              // The border takes a pixel on each side.
              height: (height - 2) / scale,
              transform: `scale(${scale})`,
            }}
            title={title}
          />
        </div>
      </div>
    </div>
  )
}
