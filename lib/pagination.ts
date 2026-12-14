const pageRadius = 3;

export function paginationLimit(pageSize: number) {
  return pageRadius * pageSize + 1;
}

export function nextPageCount(rowCount: number, pageSize: number) {
  return Math.max(0, Math.ceil(rowCount / pageSize) - 1);
}

export function pageNumbers(page: number, nextPages: number) {
  const first = Math.max(1, page - pageRadius);
  return Array.from({ length: page + nextPages - first + 1 }, (_, index) => first + index);
}
