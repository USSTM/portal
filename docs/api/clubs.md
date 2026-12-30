# Public Clubs API

The public Clubs API exposes the profiles of active Clubs without
authentication. Archived Clubs and the USSTM Club are never included.

## List Clubs

```http
GET /api/v1/clubs
```

There are no query parameters. Results are ordered by `fullName` ascending.

## Response

```json
{
  "clubs": [
    {
      "id": "1c7a02f4-0737-4482-9f44-bfa664b3763d",
      "shortName": "Club",
      "fullName": "Example Club",
      "type": "student_group",
      "description": "Example description",
      "instagramUrl": "https://www.instagram.com/exampleclub",
      "linkUrl": "https://example.com/",
      "publicEmail": "hello@example.com",
      "logoUrl": "https://usstm-website-files.s3.ca-central-1.amazonaws.com/logos/0b7e6a53-9f0c-4d0e-8d8e-2f5f4f4b1f2a.webp"
    }
  ]
}
```

- `type` is `student_group` or `course_union`.
- `description` is plain text of at most 300 characters.
- `instagramUrl` and `linkUrl` are HTTPS URLs.
- `logoUrl` is a public WebP image no larger than 512×512. A new logo gets a new
  URL, so the file at a URL never changes.
- `type`, `description`, `instagramUrl`, `linkUrl`, `publicEmail`, and `logoUrl`
  are `null` until someone sets them.

The private Club contact email is never included.

## HTTP Behavior

- `GET` and `HEAD` are supported.
- Other methods are not supported.
- `Access-Control-Allow-Origin: *` permits credential-free browser access.
- Responses use `Cache-Control: public, max-age=60`.
