// Never use the host's local date: the Windows and Railway hosts can differ.
const format = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
  fractionalSecondDigits: 3, hourCycle: "h23",
});

function japanTime(instant = new Date()) {
  const p = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, value]));
  const day = p.year + "-" + p.month + "-" + p.day;
  const time = p.hour + ":" + p.minute + ":" + p.second + "." + p.fractionalSecond;
  const schoolYear = Number(p.year) - (Number(p.month) < 4 ? 1 : 0);
  return { day, timestamp: day + "T" + time + "+09:00", schoolYear };
}
module.exports = { japanTime };
