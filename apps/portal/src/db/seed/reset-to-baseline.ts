import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { sql } from 'drizzle-orm'

import { getDb } from '../index.ts'
import {
  importLegacyExport,
  loadLegacyExport,
} from '../../migrations/legacy/import.ts'
import { importResourcesSeed, loadResourcesSeed } from './import-resources.ts'
import {
  importShiftSlotsSeed,
  loadShiftSlotsSeed,
} from './import-shift-slots.ts'
import { ensureUsstmClub } from './usstm-club.ts'

const representativeFixturesPath = fileURLToPath(
  new URL('../../migrations/legacy/fixtures/representative/', import.meta.url),
)

// The migrations are the only definition of the built-in Pages.
const builtInPagesPaths = [
  '0023_add-built-in-pages.sql',
  '0024_add-home-page.sql',
].map((name) => new URL(`../../../drizzle/${name}`, import.meta.url))

const MUTABLE_TABLES = [
  'administrators',
  'audit_entries',
  'board_members',
  'bookings',
  'club_access',
  'clubs',
  'editors',
  'event_organizers',
  'events',
  'members',
  'page_revisions',
  'pages',
  'resources',
  'room_b_bookings',
  'shift_slots',
]

export function assertTestDatabase(): void {
  const connectionString = process.env.DATABASE_URL ?? ''
  const databaseName = new URL(connectionString).pathname.replace(/^\//, '')
  if (!databaseName.includes('test')) {
    throw new Error(
      `Refusing to reset database "${databaseName}": DATABASE_URL must point at a ` +
        'test database (name containing "test").',
    )
  }
}

export interface BaselineReport {
  legacy: {
    clubs: number
    events: number
    organizers: number
  }
  resources: number
  shiftSlots: number
}

/**
 * Truncates every mutable table and reseeds it to the production day-one
 * baseline: legacy Clubs/Events/Organizers (representative fixtures) plus the
 * curated Resources, Office Hours Shift Slots, and built-in Pages.
 */
export async function resetDatabaseToBaseline(): Promise<BaselineReport> {
  assertTestDatabase()

  await getDb().execute(
    sql.raw(
      `TRUNCATE TABLE ${MUTABLE_TABLES.join(', ')} RESTART IDENTITY CASCADE;`,
    ),
  )

  await ensureUsstmClub()
  for (const path of builtInPagesPaths)
    await getDb().execute(sql.raw(await readFile(path, 'utf8')))

  const legacyExport = await loadLegacyExport(representativeFixturesPath)
  const legacyReport = await importLegacyExport(legacyExport)

  const resourcesSeed = await loadResourcesSeed()
  const resourcesReport = await importResourcesSeed(resourcesSeed)

  const shiftSlotsSeed = await loadShiftSlotsSeed()
  const shiftSlotsReport = await importShiftSlotsSeed(shiftSlotsSeed)

  return {
    legacy: legacyReport.database.inserted,
    resources: resourcesReport.inserted,
    shiftSlots: shiftSlotsReport.inserted,
  }
}
