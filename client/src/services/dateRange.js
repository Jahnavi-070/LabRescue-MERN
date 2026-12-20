export function dateInput(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function defaultDashboardRange() {
  const today = new Date();
  return {
    from: dateInput(new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000)),
    to: dateInput(today)
  };
}
