import { useLayoutEffect, useRef } from 'react'
import { formatShortTime, minutesOf, weekdayOf } from '@/lib/free-time'
import { type CurrentWeekItem } from '@/lib/parse-week'
import { describeCommitment, isUpcoming, kindOf, weekdayShort } from '@/lib/week'

// The week drawn from real data: Monday first, 6 AM to 10 PM. Blocks use the same colors as
// the list below (Gym orange). For screen readers each day is a list of its blocks, each
// named in full; on screen a block shows its first word only where it fits.
export const gridStart = 6 * 60

export const gridEnd = 22 * 60

export const gridY = (minutes: number) =>
  22 + ((Math.min(Math.max(minutes, gridStart), gridEnd) - gridStart) / (gridEnd - gridStart)) * 172

export const gridDays = [1, 2, 3, 4, 5, 6, 0]

export function WeekGrid({
  items,
  changed,
  today,
}: {
  items: CurrentWeekItem[]
  changed: Set<string>
  today: string
}) {
  // A block's label shows only where it fits; the list below names every block.
  const grid = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    grid.current?.querySelectorAll<HTMLElement>('.event').forEach((block) => {
      delete block.dataset.clipped
      if (block.scrollWidth > block.clientWidth + 1) block.dataset.clipped = 'true'
    })
  })
  return (
    <section className="week-grid drawn" aria-label="Your week at a glance" ref={grid}>
      <div className="grid-times" aria-hidden="true">
        {[6, 10, 14, 18, 22].map((hour) => (
          <span key={hour} style={{ top: gridY(hour * 60) - 7 }}>
            {formatShortTime(hour * 60).replace(/ ([AP])M/, (_, half: string) =>
              half.toLowerCase(),
            )}
          </span>
        ))}
      </div>
      <div className="day-columns">
        {gridDays.map((day) => (
          <div className="day-column" key={day} role="list" aria-label={weekdayNames[day]}>
            <b aria-hidden="true">{weekdayShort[day][0]}</b>
            {items
              .filter(
                (item) =>
                  item.start &&
                  isUpcoming(item, today) &&
                  (item.date ? weekdayOf(item.date) === day : item.days.includes(day)),
              )
              .map((item) => {
                const top = gridY(minutesOf(item.start))
                const height = Math.max(6, gridY(minutesOf(item.end)) - top)
                return (
                  <span
                    key={item.id}
                    role="listitem"
                    className={`event ${kindOf(item.type)} ${changed.has(item.id) ? 'is-changed' : ''}`}
                    style={{ top, height }}
                    title={`${item.title} · ${describeCommitment(item, today)}`}
                  >
                    <span aria-hidden="true">{height >= 16 ? item.title.split(' ')[0] : ''}</span>
                    <span className="visually-hidden">
                      {item.title}, {formatShortTime(item.start)} to {formatShortTime(item.end)}
                      {changed.has(item.id) ? ', changed' : ''}
                    </span>
                  </span>
                )
              })}
          </div>
        ))}
      </div>
    </section>
  )
}

const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
