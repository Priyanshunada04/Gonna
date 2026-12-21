// The choices on the Settings screen, kept per mode (gonna.<mode>.settings). Pure; unit-tested
// in settings.test.ts.

// Minutes before a plan that Gonna checks in; null is off.
export type CheckInLead = 15 | 30 | 60 | null

export type Settings = {
  // Home's banner, the demo's notification, "I'll check in at …" and the calendar alarm.
  checkInLead: CheckInLead
  // The hour (24h) "Did you make it?" comes on a plan's day.
  eveningHour: number
  // Off: the Saved step offers typing the details instead, and no screenshot is sent.
  readScreenshots: boolean
}

export const defaultSettings: Settings = {
  checkInLead: 30,
  eveningHour: 20,
  readScreenshots: true,
}

export const checkInLeads: CheckInLead[] = [15, 30, 60, null]
export const eveningHours = [18, 19, 20, 21, 22, 23]

// What was stored, with anything missing or not on offer back at its default.
export function cleanSettings(saved: unknown): Settings {
  const value = (saved && typeof saved === 'object' ? saved : {}) as Partial<Settings>
  return {
    checkInLead: checkInLeads.includes(value.checkInLead as CheckInLead)
      ? (value.checkInLead as CheckInLead)
      : defaultSettings.checkInLead,
    eveningHour: eveningHours.includes(value.eveningHour as number)
      ? (value.eveningHour as number)
      : defaultSettings.eveningHour,
    readScreenshots:
      typeof value.readScreenshots === 'boolean'
        ? value.readScreenshots
        : defaultSettings.readScreenshots,
  }
}
