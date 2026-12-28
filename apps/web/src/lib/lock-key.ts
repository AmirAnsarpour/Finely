/** Kept apart from lock.ts, because the script that runs before the first paint needs only this. */
export const LOCK_KEY = "finely.lock"; export const OPEN_KEY = "finely.open";
/** Closes the app before anything of it is drawn. If the rest never loads, it stays closed. */
export const lockScript = `var k=localStorage.getItem("${LOCK_KEY}");if(k&&/^\\/app(\\/|$)/.test(location.pathname)){var o=+sessionStorage.getItem("${OPEN_KEY}");if(!o||Date.now()-o>JSON.parse(k).after*1000)document.documentElement.setAttribute("data-locked","")}`;
