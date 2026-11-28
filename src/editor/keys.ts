// Pure keyboard helpers. No Obsidian imports.
import type { Cell, Layout } from '../model';

/** The cell an arrow key moves the selection to, or null at the table's edge. */
export function arrowTarget(L: Layout, G: (Cell | null)[][], k: string, key: string): string | null {
	const c = L.cells.find(x => x.k === k);
	if (!c) return null;
	let t: Cell | null | undefined = null;
	if (key === 'ArrowUp' && c.r0 > 0) t = G[c.r0 - 1]?.[c.c0];
	if (key === 'ArrowDown' && c.r1 < L.n - 1) t = G[c.r1 + 1]?.[c.c0];
	if (key === 'ArrowLeft' && c.c0 > 0) t = G[c.r0]?.[c.c0 - 1];
	if (key === 'ArrowRight' && c.c1 < L.maxCol) t = G[c.r0]?.[c.c1 + 1];
	return t?.k ?? null;
}
