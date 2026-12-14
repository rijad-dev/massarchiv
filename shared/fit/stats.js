// Kleine Statistik für die Engine. Rein und ohne Abhängigkeiten, läuft in
// Browser und Node.

// Median der endlichen Zahlen; gibt es keine, NaN.
export function median(nums) {
  const s = nums.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Quantil einer diskreten Verteilung auf dem Gitter.
export function quantile(grid, post, q) {
  let acc = 0;
  for (let i = 0; i < grid.length; i++) {
    acc += post[i];
    if (acc >= q) return grid[i];
  }
  return grid[grid.length - 1];
}
