/** Follow-up dates are calendar dates in the viewer's local time, not UTC deadlines. */
export function localCalendarDate(date: Date): string {
  const two=(value:number)=>String(value).padStart(2,'0');
  return `${String(date.getFullYear()).padStart(4,'0')}-${two(date.getMonth()+1)}-${two(date.getDate())}`;
}
export function isOverdue(status: 'open'|'completed', dueDate: string|null, today: string): boolean {
  return status === 'open' && dueDate !== null && dueDate < today;
}
