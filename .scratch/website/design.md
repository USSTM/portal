# Website design: Pennants

The approved visual direction for `apps/website`. Open [`design.html`](design.html) in a browser to click through Home, Events, Clubs, Team, and Governance. It is a sketch: copy its look, not its code. Board names and the Math Course Union description are made up, and some Club short names are guesses. The real site uses Portal data.

## Idea

The logo is a column whose stripes end in points. Page titles sit in the column's capital, and content hangs below it as pennants. The look comes from type, colour, and the logo. There is one photo, behind the hero on Home; no other photos decorate the site.

## Type and colour

- Headings: Aleo 800. Body: Figtree 400, 600, and 700. Serve both from the website rather than Google.
- Navy `#002956` is the main background and the text colour on every light or bright surface.
- Sky `#8fd0ff`, coral `#ff8a73`, mint `#8fe0c4`, and white are pennant and section colours. They rotate and carry no meaning.
- Empty days: `#0d3f75` with `#c9dcf0` text. Footer: `#001b3a`.
- The lowest text contrast is 6.3:1, navy on coral. Focus outlines are coral on navy, and navy on light or bright surfaces.

## Pages

- **Home:** hero with the full name, "Our motto: *Quaerere Miror*, seek to wonder", and the logo; this week; What is USSTM, with the numbers and four values; Clubs; funding; questions; land acknowledgement.
- **This week:** seven day pennants, longer on busier days. On phones they stack and empty days are hidden. In a week with no Events, show the next Event with links to Clubs and funding.
- **Events:** a List and Month switch, with List first.
  - List: grouped by month, a date pennant beside each Event, and details that open in place.
  - Month: weeks start on Monday, today is marked, and choosing an Event shows its details below the grid. Multi-day Events are bars across their days, with "continues" on later weeks. On phones, days with Events are small pennants, and choosing a day lists its Events below.
  - Multi-day Events show both dates everywhere.
- **Clubs:** course unions, then student groups, then how to start one. A Club without a logo shows its short name on a pennant.
- **Team:** Executive, Directors, and Staff as pennants with initials until there are photos, then committees.
- **Text Pages:** a contents list, a readable line length, ruled document lists, and mint callouts. Governance is the example.

The text of What is USSTM, the questions, and the land acknowledgement comes from the `home` Page, so Editors can change it without a deploy.

## Rules

- No parallax or carousels. Respect reduced motion.
- The Home backdrop is the TMU campus from above, the lower part of a photo from [torontomu.ca](https://www.torontomu.ca/content/dam/about/about-header.jpg), in `apps/website/src/assets` with a taller cut for screens up to 600px. On wide screens the green quad shows between the name and the logo. It is decoration, so it is a CSS background. It runs behind the header on Home. Over it is an even navy at 68%, fading to solid navy only at the bottom. White text and the outline button need 4.5:1, and the logo 3:1, against the brightest pixel behind them at every width. At 68% they have at least 5.3:1. Measure again before lightening it or changing the photo.
- The logo is always white on navy, including the browser tab icon.
- Touch targets are at least 44px high.
- The header stays exactly in place between pages: always leave room for the scrollbar, preload the main fonts, and open menus over the page instead of pushing it down.
- The sketch switches views with JavaScript. The website must also work without it, so views, months, and selected days are links with their own addresses.
