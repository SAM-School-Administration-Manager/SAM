import type { SchoolModules } from '../lib/types'

export const BASELINE_MODULES: SchoolModules = {
  results: false,
  fees: false,
  announcements: false,
  admissions: false,
  timetable: false,
  website: true,
}

export const ACTIVE_MODULES: SchoolModules = {
  results: true,
  fees: true,
  announcements: true,
  admissions: true,
  timetable: false,
  website: true,
}
