const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function toDate(isoDate) {
  return new Date(isoDate + 'T00:00:00Z');
}

function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(isoDate, days) {
  const date = toDate(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

function dayOfWeek(isoDate) {
  return toDate(isoDate).getUTCDay();
}

function isSunday(isoDate) {
  return dayOfWeek(isoDate) === 0;
}

function isWeekend(isoDate) {
  const day = dayOfWeek(isoDate);
  return day === 5 || day === 6;
}

function weekDates(weekStart) {
  const dates = [];
  for (let i = 0; i < 7; i++) {
    dates.push(addDays(weekStart, i));
  }
  return dates;
}

function sundayOf(isoDate) {
  return addDays(isoDate, -dayOfWeek(isoDate));
}

function todayInCairo() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
}

module.exports = { addDays, dayOfWeek, isSunday, isWeekend, weekDates, sundayOf, todayInCairo, DAY_NAMES };
