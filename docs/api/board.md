# Public Board API

The public board API exposes the Board Members shown on the website, without
authentication. Only active Members with Board Member authority and "Show on
website" turned on are included.

## List Board Members

```http
GET /api/v1/board
```

There are no query parameters. Results are ordered by the display order that
Administrators set, lowest first, then by `name`.

## Response

```json
{
  "boardMembers": [
    {
      "name": "Jane Doe",
      "position": "President",
      "group": "executive",
      "photoUrl": "https://usstm-website-files.s3.ca-central-1.amazonaws.com/photos/0b7e6a53-9f0c-4d0e-8d8e-2f5f4f4b1f2a.webp",
      "publicEmail": "president@example.com"
    }
  ]
}
```

- `position` is the Board Position.
- `group` is `executive`, `director`, or `staff`.
- `photoUrl` is a public WebP image no larger than 800×800. A new photo gets a
  new URL, so the file at a URL never changes.
- `group`, `photoUrl`, and `publicEmail` are `null` when not set.

Member IDs, sign-in emails, and the order and visibility settings are never
included.

## HTTP Behavior

- `GET` and `HEAD` are supported.
- Other methods are not supported.
- `Access-Control-Allow-Origin: *` permits credential-free browser access.
- Responses use `Cache-Control: public, max-age=60`.
