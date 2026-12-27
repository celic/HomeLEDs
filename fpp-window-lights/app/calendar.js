/* Calendar pages for the Schedule screen: which days a week or month shows, and what plays on each. No page and no FPP needed. */
(function (root) {
  'use strict';
  const L = typeof module !== 'undefined' && module.exports ? require('./shows.js') : root.Shows;
  const add = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n), first = (d, n) => new Date(d.getFullYear(), d.getMonth() + (n || 0), 1);
  // Rounded, because a day is 23 or 25 hours long when the clocks change.
  const apart = (from, to) => Math.round((add(to, 0) - add(from, 0)) / 864e5);

  // The days on the page that holds this date: seven for a week, whole weeks for a month.
  function page(date, view) {
    const month = view === 'month', from = month ? first(date) : add(date, 0), start = add(from, -from.getDay());
    const count = month ? Math.ceil(apart(start, first(date, 1)) / 7) * 7 : 7;
    return Array.from({ length: count }, (_, n) => add(start, n));
  }
  const sameMonth = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
  const isNow = (date, view, now) => view === 'month' ? sameMonth(date, now) : apart(page(date, 'week')[0], page(now, 'week')[0]) === 0;
  // The date to stand on after an arrow: the same weekday, or the month's first day. In the current month that is today.
  function step(date, view, n, now) {
    if (view !== 'month') return add(date, 7 * n);
    const to = first(date, n); return sameMonth(to, now) ? add(now, 0) : to;
  }
  function title(date, view) {
    if (view === 'month') return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const days = page(date, 'week'), short = d => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }); return short(days[0]) + ' to ' + short(days[6]);
  }

  // What plays on these days: [{ id, e, d, a, b, day, shift, skipped }], where d counts days from the first and a and b are minutes after that day's midnight.
  // Lights are for the night, so a day runs from noon to noon: what plays in the early morning belongs to the evening before, at minutes past 1440.
  // day is the one it is set for in FPP, and shift is how many minutes were added.
  // fpp is FPP's own list for the same days, if it has sent one. draft { i, e } is an entry being edited, with i = -1 for a new one.
  function plan(schedule, days, { sunOf, fpp, draft }) {
    const out = [], list = schedule.map((e, id) => ({ e, id }));
    if (draft && draft.i < 0) list.push({ e: draft.e, id: -1 });
    for (const { e, id } of list) {
      const mine = !!draft && draft.i === id, now = mine ? draft.e : e;
      if (fpp && !mine) {
        for (const t of fpp.filter(x => x.id === id)) { const s = new Date(t.startTime * 1000), a = s.getHours() * 60 + s.getMinutes(); out.push({ id, e: now, d: apart(days[0], s), a, b: a + (t.endTime - t.startTime) / 60 }); }
      } else if (mine || Number(e.enabled)) {
        // One day more on both sides, for what is skipped on the first day and the early morning after the last.
        for (let d = -1; d <= days.length; d++) { const day = add(days[0], d); if (L.plays(now, day)) { const s = L.span(now, sunOf(day)); out.push({ id, e: now, d, a: s.a, b: L.isShow(now) ? s.b : s.a }); } }
      }
    }
    // The show higher in FPP's list wins; one that would start while it plays is skipped.
    const rank = b => b.id < 0 ? schedule.length : b.id, at = b => b.d * 1440;
    for (const b of out) b.skipped = L.isShow(b.e) && out.some(o => L.isShow(o.e) && Number(o.e.enabled) && rank(o) < rank(b) && at(o) + o.a <= at(b) + b.a && at(o) + o.b > at(b) + b.a);
    for (const b of out) { b.day = b.d; b.shift = b.a < 720 && b.b <= 720 ? 1440 : 0; if (b.shift) { b.d--; b.a += 1440; b.b += 1440; } }
    return out.filter(b => b.d >= 0 && b.d < days.length).sort((x, y) => x.d - y.d || x.a - y.a || rank(x) - rank(y));
  }

  // The one that stands for a day: the longest that really plays.
  const lead = list => list.slice().sort((x, y) => x.skipped - y.skipped || L.isShow(y.e) - L.isShow(x.e) || (y.b - y.a) - (x.b - x.a))[0] || null;

  const api = { page, step, isNow, title, plan, lead, apart };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Calendar = api;
})(this);
