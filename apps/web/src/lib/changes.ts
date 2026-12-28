/** Tells every mounted query that data was written, so a page, the sidebar badges and an open dialog stay in step. */
export const dataChanged = () => window.dispatchEvent(new Event("finely:changed"));
