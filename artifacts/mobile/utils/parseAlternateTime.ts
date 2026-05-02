const DAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

function defaultGuess(now: Date): Date {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(19, 0, 0, 0);
  return d;
}

export function parseAlternateTime(input: string | null | undefined, now: Date = new Date()): Date {
  if (!input || !input.trim()) return defaultGuess(now);

  const direct = new Date(input);
  if (!isNaN(direct.getTime()) && /\d{4}/.test(input)) {
    return direct;
  }

  const lower = input.toLowerCase();

  let day = new Date(now);
  let dayMatched = false;

  if (/\btomorrow\b/.test(lower)) {
    day = new Date(now);
    day.setDate(day.getDate() + 1);
    dayMatched = true;
  } else if (/\btonight\b|\btoday\b/.test(lower)) {
    day = new Date(now);
    dayMatched = true;
  } else {
    for (const [name, weekday] of Object.entries(DAY_MAP)) {
      const re = new RegExp(`\\b${name}\\b`);
      if (re.test(lower)) {
        const today = day.getDay();
        let diff = (weekday - today + 7) % 7;
        if (diff === 0) diff = 7;
        day.setDate(day.getDate() + diff);
        dayMatched = true;
        break;
      }
    }
  }

  let hour: number | null = null;
  let minute = 0;

  if (/\bnoon\b/.test(lower)) {
    hour = 12;
    minute = 0;
  } else if (/\bmidnight\b/.test(lower)) {
    hour = 0;
    minute = 0;
  } else {
    const m = lower.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
    if (m) {
      let h = parseInt(m[1], 10);
      const mm = m[2] ? parseInt(m[2], 10) : 0;
      const meridiem = m[3];
      if (meridiem === "pm" && h < 12) h += 12;
      else if (meridiem === "am" && h === 12) h = 0;
      else if (!meridiem && h >= 1 && h <= 7) h += 12;
      else if (!meridiem && /\b(tonight|evening|night)\b/.test(lower) && h < 12) h += 12;
      if (h >= 0 && h <= 23 && mm >= 0 && mm <= 59) {
        hour = h;
        minute = mm;
      }
    }
  }

  if (!dayMatched) {
    day = new Date(now);
    day.setDate(day.getDate() + 1);
  }

  day.setHours(hour ?? 19, minute, 0, 0);

  if (day.getTime() < now.getTime()) {
    day.setDate(day.getDate() + 1);
  }

  return day;
}
