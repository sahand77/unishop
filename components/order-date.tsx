const orderDateFormat = new Intl.DateTimeFormat("fa-IR", {
  calendar: "persian",
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function OrderDate({ created }: { created: number }) {
  const date = new Date(created);
  return <time dateTime={date.toISOString()} dir="ltr">{orderDateFormat.format(date)}</time>;
}
