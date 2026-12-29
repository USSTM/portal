import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import {
  check,
  boolean,
  date,
  jsonb,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  uuid,
  unique,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'

export const memberLifecycle = pgEnum('member_lifecycle', [
  'active',
  'deactivated',
])

export const clubLifecycle = pgEnum('club_lifecycle', ['active', 'archived'])

export const clubType = pgEnum('club_type', ['student_group', 'course_union'])

export const boardGroup = pgEnum('board_group', [
  'executive',
  'director',
  'staff',
])

export const resourceCategory = pgEnum('resource_category', [
  'finance',
  'operations',
])

export const pageNavigation = pgEnum('page_navigation', [
  'hidden',
  'top_level',
  'about',
])

export const members = pgTable(
  'members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    lifecycle: memberLifecycle('lifecycle').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'members_email_normalized',
      sql`${table.email} = lower(btrim(${table.email}))`,
    ),
  ],
)

export const administrators = pgTable('administrators', {
  memberId: uuid('member_id')
    .primaryKey()
    .references(() => members.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export const editors = pgTable('editors', {
  memberId: uuid('member_id')
    .primaryKey()
    .references(() => members.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export const boardMembers = pgTable(
  'board_members',
  {
    memberId: uuid('member_id')
      .primaryKey()
      .references(() => members.id, { onDelete: 'restrict' }),
    boardPosition: text('board_position').notNull(),
    // Public profile. The public board API serves these, except the order and
    // visibility settings.
    group: boardGroup('board_group'),
    displayOrder: integer('display_order').notNull().default(0),
    publicEmail: text('public_email'),
    showOnWebsite: boolean('show_on_website').notNull().default(true),
    /** Storage key of the photo, not a URL. See features/files/storage.ts. */
    photoKey: text('photo_key'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'board_members_photo_key_format',
      sql`${table.photoKey} LIKE 'photos/%.webp'`,
    ),
    check(
      'board_members_display_order_not_negative',
      sql`${table.displayOrder} >= 0`,
    ),
    check(
      'board_members_public_email_normalized',
      sql`${table.publicEmail} = lower(btrim(${table.publicEmail})) AND ${table.publicEmail} <> ''`,
    ),
    check(
      'board_members_public_email_length',
      sql`length(${table.publicEmail}) <= 254`,
    ),
    check(
      'board_members_position_nonblank',
      sql`length(btrim(${table.boardPosition})) > 0`,
    ),
    check(
      'board_members_position_trimmed',
      sql`${table.boardPosition} = btrim(${table.boardPosition})`,
    ),
  ],
)

export const clubs = pgTable(
  'clubs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    shortName: text('short_name').notNull().unique(),
    fullName: text('full_name').notNull(),
    contactEmail: text('contact_email'),
    // Public profile. Everything here is served by the public Clubs API.
    type: clubType('type'),
    description: text('description'),
    instagramUrl: text('instagram_url'),
    linkUrl: text('link_url'),
    publicEmail: text('public_email'),
    /** Storage key of the logo, not a URL. See features/files/storage.ts. */
    logoKey: text('logo_key'),
    lifecycle: clubLifecycle('lifecycle').notNull().default('active'),
    protected: boolean('protected').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'clubs_short_name_nonblank',
      sql`length(btrim(${table.shortName})) > 0`,
    ),
    check(
      'clubs_short_name_trimmed',
      sql`${table.shortName} = btrim(${table.shortName})`,
    ),
    check(
      'clubs_full_name_nonblank',
      sql`length(btrim(${table.fullName})) > 0`,
    ),
    check('clubs_logo_key_format', sql`${table.logoKey} LIKE 'logos/%.webp'`),
    check('clubs_description_length', sql`length(${table.description}) <= 300`),
    check(
      'clubs_description_trimmed',
      sql`${table.description} = btrim(${table.description}) AND ${table.description} <> ''`,
    ),
    check(
      'clubs_instagram_url_instagram',
      sql`${table.instagramUrl} ~ '^https://(www\\.)?instagram\\.com/'`,
    ),
    check(
      'clubs_instagram_url_length',
      sql`length(${table.instagramUrl}) <= 2048`,
    ),
    check('clubs_link_url_https', sql`${table.linkUrl} ~ '^https://'`),
    check('clubs_link_url_length', sql`length(${table.linkUrl}) <= 2048`),
    check(
      'clubs_public_email_normalized',
      sql`${table.publicEmail} = lower(btrim(${table.publicEmail})) AND ${table.publicEmail} <> ''`,
    ),
    check(
      'clubs_public_email_length',
      sql`length(${table.publicEmail}) <= 254`,
    ),
  ],
)

export const clubAccess = pgTable(
  'club_access',
  {
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'restrict' }),
    clubId: uuid('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'restrict' }),
  },
  (table) => [primaryKey({ columns: [table.memberId, table.clubId] })],
)

export const events = pgTable(
  'events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    location: text('location').notNull(),
    address: text('address').notNull(),
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true }).notNull(),
    published: boolean('published').notNull().default(true),
    owningClubId: uuid('owning_club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'restrict' }),
    creatorMemberId: uuid('creator_member_id').references(() => members.id, {
      onDelete: 'set null',
    }),
    lastEditorMemberId: uuid('last_editor_member_id').references(
      () => members.id,
      {
        onDelete: 'set null',
      },
    ),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check('events_title_nonblank', sql`length(btrim(${table.title})) > 0`),
    check(
      'events_description_nonblank',
      sql`length(btrim(${table.description})) > 0`,
    ),
    check(
      'events_location_nonblank',
      sql`length(btrim(${table.location})) > 0`,
    ),
    check('events_address_nonblank', sql`length(btrim(${table.address})) > 0`),
    check(
      'events_end_after_start',
      sql`${table.endAt} >= ${table.startAt} + interval '1 hour'`,
    ),
  ],
)

export const eventOrganizers = pgTable(
  'event_organizers',
  {
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    clubId: uuid('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'restrict' }),
  },
  (table) => [primaryKey({ columns: [table.eventId, table.clubId] })],
)

export const resources = pgTable(
  'resources',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    category: resourceCategory('category').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    url: text('url').notNull(),
    displayOrder: integer('display_order').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check('resources_title_nonblank', sql`length(btrim(${table.title})) > 0`),
    check(
      'resources_description_nonblank',
      sql`length(btrim(${table.description})) > 0`,
    ),
    check('resources_url_https', sql`${table.url} ~ '^https://'`),
  ],
)

export const shiftSlots = pgTable(
  'shift_slots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    startTime: time('start_time').notNull(),
    endTime: time('end_time').notNull(),
  },
  (table) => [
    unique('shift_slots_start_end_unique').on(table.startTime, table.endTime),
    check(
      'shift_slots_end_after_start',
      sql`${table.endTime} > ${table.startTime}`,
    ),
  ],
)

export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'restrict' }),
    date: date('date').notNull(),
    shiftSlotId: uuid('shift_slot_id')
      .notNull()
      .references(() => shiftSlots.id, { onDelete: 'restrict' }),
    displayName: text('display_name').notNull(),
    boardPosition: text('board_position').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique('bookings_member_date_slot_unique').on(
      table.memberId,
      table.date,
      table.shiftSlotId,
    ),
  ],
)

export const roomBBookings = pgTable(
  'room_b_bookings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    date: date('date').notNull(),
    startHour: integer('start_hour').notNull(),
    clubId: uuid('club_id').references(() => clubs.id, {
      onDelete: 'restrict',
    }),
    memberId: uuid('member_id').references(() => members.id, {
      onDelete: 'restrict',
    }),
    bookedByMemberId: uuid('booked_by_member_id').references(() => members.id, {
      onDelete: 'restrict',
    }),
    bookedByEmail: text('booked_by_email').notNull(),
    ownerLabel: text('owner_label').notNull(),
    boardPosition: text('board_position'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByEmail: text('cancelled_by_email'),
  },
  (table) => [
    check(
      'room_b_bookings_exactly_one_owner',
      sql`(${table.clubId} IS NOT NULL) <> (${table.memberId} IS NOT NULL)`,
    ),
    check(
      'room_b_bookings_opening_hours',
      sql`${table.startHour} >= 8 AND ${table.startHour} < 22`,
    ),
    check(
      'room_b_bookings_owner_label_nonblank',
      sql`length(btrim(${table.ownerLabel})) > 0`,
    ),
    check(
      'room_b_bookings_creator_email_normalized',
      sql`length(btrim(${table.bookedByEmail})) > 0 AND ${table.bookedByEmail} = lower(btrim(${table.bookedByEmail}))`,
    ),
    check(
      'room_b_bookings_cancellation_attribution',
      sql`(${table.cancelledAt} IS NULL) = (${table.cancelledByEmail} IS NULL)`,
    ),
    uniqueIndex('room_b_bookings_active_hour_unique')
      .on(table.date, table.startHour)
      .where(sql`${table.cancelledAt} IS NULL`),
    index('room_b_bookings_club_date_idx').on(table.clubId, table.date),
    index('room_b_bookings_member_date_idx').on(table.memberId, table.date),
  ],
)

export const auditEntries = pgTable('audit_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: uuid('target_id').notNull(),
  changedValues: jsonb('changed_values').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

// Page content is validated by @usstm/content before it is stored; the checks
// here are a backstop. Migration 0022 also adds a trigger protecting built-in
// Pages.
function pageContentChecks(
  prefix: string,
  table: Record<
    'slug' | 'title' | 'description' | 'body' | 'navigationOrder',
    AnyPgColumn
  >,
) {
  return [
    check(
      `${prefix}_slug_format`,
      sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(${table.slug}) <= 80`,
    ),
    check(
      `${prefix}_title_format`,
      sql`${table.title} = btrim(${table.title}) AND length(${table.title}) BETWEEN 1 AND 120`,
    ),
    check(
      `${prefix}_description_format`,
      sql`${table.description} = btrim(${table.description}) AND length(${table.description}) BETWEEN 1 AND 300`,
    ),
    check(`${prefix}_body_length`, sql`length(${table.body}) <= 100000`),
    check(
      `${prefix}_navigation_order_range`,
      sql`${table.navigationOrder} BETWEEN 0 AND 9999`,
    ),
  ]
}

export const pages = pgTable(
  'pages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    body: text('body').notNull(),
    published: boolean('published').notNull().default(false),
    navigation: pageNavigation('navigation').notNull().default('hidden'),
    navigationOrder: integer('navigation_order').notNull().default(0),
    builtIn: boolean('built_in').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Also the token that detects conflicting saves, so always set from
    // JavaScript, at millisecond precision.
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    ...pageContentChecks('pages', table),
    // The website's logo already links to the home page.
    check(
      'pages_home_not_in_navigation',
      sql`${table.slug} <> 'home' OR ${table.navigation} = 'hidden'`,
    ),
  ],
)

/** A Page as it was after each save. This, not audit_entries, is its record. */
export const pageRevisions = pgTable(
  'page_revisions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    pageId: uuid('page_id')
      .notNull()
      .references(() => pages.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull(),
    body: text('body').notNull(),
    slug: text('slug').notNull(),
    published: boolean('published').notNull(),
    navigation: pageNavigation('navigation').notNull(),
    navigationOrder: integer('navigation_order').notNull(),
    authorEmail: text('author_email').notNull(),
    /** Set when this save restored an earlier revision. */
    restoredFromId: uuid('restored_from_id').references(
      (): AnyPgColumn => pageRevisions.id,
    ),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('page_revisions_page_created_idx').on(table.pageId, table.createdAt),
    check(
      'page_revisions_author_email_normalized',
      sql`length(${table.authorEmail}) > 0 AND ${table.authorEmail} = lower(btrim(${table.authorEmail}))`,
    ),
    ...pageContentChecks('page_revisions', table),
  ],
)
