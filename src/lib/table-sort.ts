export type SortDirection = 'asc' | 'desc';

export interface SortState {
  key: string;
  dir: SortDirection;
}

const viCollator = new Intl.Collator('vi', {
  numeric: true,
  sensitivity: 'base',
});

export function toggleSortState(
  current: SortState | null,
  key: string,
  defaultDir: SortDirection = 'asc'
): SortState {
  if (current && current.key === key) {
    return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  }
  return { key, dir: defaultDir };
}

export function compareSortValues(a: unknown, b: unknown, dir: SortDirection): number {
  const aEmpty = a === null || a === undefined || a === '';
  const bEmpty = b === null || b === undefined || b === '';
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;

  let cmp = 0;
  if (typeof a === 'number' && typeof b === 'number') {
    cmp = a - b;
  } else if (typeof a === 'boolean' && typeof b === 'boolean') {
    cmp = Number(a) - Number(b);
  } else {
    cmp = viCollator.compare(String(a), String(b));
  }
  return dir === 'asc' ? cmp : -cmp;
}

export function sortRows<T>(
  rows: T[],
  sort: SortState | null,
  accessors: Record<string, (row: T) => unknown>
): T[] {
  if (!sort || !sort.key) return rows;
  const getter = accessors[sort.key];
  if (!getter) return rows;
  return [...rows].sort((a, b) => compareSortValues(getter(a), getter(b), sort.dir));
}
