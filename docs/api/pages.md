# Public Pages API

The public Pages API exposes published website Pages without authentication.
Unpublished Pages are never included, and neither are authors, IDs, or revision
history.

## List Pages

```http
GET /api/v1/pages
```

There are no query parameters. Results are ordered by `navigationOrder`, then
`title`, then `slug`. Pages hidden from the navigation are included.

The home Page has the slug `home` and is always `hidden`: it can never be placed
in the navigation. The website serves it at `/`, not `/home`.

```json
{
  "pages": [
    {
      "slug": "events",
      "title": "Events",
      "description": "Upcoming and past science student events.",
      "navigation": "top_level",
      "navigationOrder": 10
    }
  ]
}
```

- `navigation` is `hidden`, `top_level`, or `about`.
- `navigationOrder` is a whole number from 0 to 9999. It orders Pages within
  their place in the navigation.

## Get one Page

```http
GET /api/v1/pages/{slug}
```

```json
{
  "page": {
    "slug": "events",
    "title": "Events",
    "description": "Upcoming and past science student events.",
    "body": "{% events /%}",
    "updatedAt": "2026-12-28T17:00:00.000Z"
  }
}
```

- `body` is Markdoc source. Render it with `renderContent` from
  `@usstm/content`, which defines the tags and checks the source again. Level 1
  headings are not allowed; show `title` as the heading.

An unknown, invalid, or unpublished slug returns `404`:

```json
{ "error": { "code": "not_found", "message": "Page not found" } }
```

## HTTP Behavior

- `GET` and `HEAD` are supported.
- Other methods are not supported.
- `Access-Control-Allow-Origin: *` permits credential-free browser access.
- Responses use `Cache-Control: public, max-age=60`.
