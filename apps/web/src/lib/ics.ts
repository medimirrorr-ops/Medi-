// Re-scan reminders as a calendar file: works on every phone and laptop, offline, with no server or push permission.
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const ymd = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Lines longer than 75 octets must be folded (RFC 5545 §3.1). */
function fold(line: string) {
  const bytes = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (bytes.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function reminderIcs({ id, title, body, date }: { id: string; title: string; body: string; date: Date }) {
  const end = new Date(date);
  end.setDate(end.getDate() + 1);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MediMirror//Re-scan reminder//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${id}-${ymd(date)}@medimirror.local`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART;VALUE=DATE:${ymd(date)}`,
    `DTEND;VALUE=DATE:${ymd(end)}`,
    `SUMMARY:${esc(title)}`,
    `DESCRIPTION:${esc(body)}`,
    'BEGIN:VALARM',
    'TRIGGER:PT9H', // 09:00 on the day
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return new Blob([lines.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
}

export function download(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** One daily 09:00 reminder per medicine, for as many days as prescribed (default 7). */
export function medicineIcs(rxId: string, items: { id: string; name: string; strength: string; dose: string; days: number }[], titleFor: (name: string) => string, start = new Date()) {
  const first = new Date(start);
  first.setDate(first.getDate() + (first.getHours() >= 9 ? 1 : 0));
  const local = (d: Date) => `${ymd(d)}T090000`;
  const events = items.flatMap((i) => {
    const title = titleFor([i.name, i.strength].filter(Boolean).join(' '));
    return [
      'BEGIN:VEVENT',
      `UID:${rxId}-${i.id}@medimirror.local`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${local(first)}`,
      'DURATION:PT15M',
      `RRULE:FREQ=DAILY;COUNT=${Math.min(Math.max(i.days || 7, 1), 90)}`,
      `SUMMARY:${esc(title)}`,
      `DESCRIPTION:${esc(i.dose || '')}`,
      'BEGIN:VALARM',
      'TRIGGER:PT0M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(title)}`,
      'END:VALARM',
      'END:VEVENT',
    ];
  });
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MediMirror//Medicine reminder//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'];
  return new Blob([lines.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
}
