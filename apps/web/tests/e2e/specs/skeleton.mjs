// On a slow network the skeleton has the shape of the page, and the data takes its place without a jump or a blink.
import { browser, done, ok, sql } from "../lib.mjs";
const A = await browser("skeleton", 9597);
await A.signup("skeleton@x.io");
const uid = sql(`select id from auth.users where email='skeleton@x.io'`);
sql(`insert into finely.cheques(user_id,direction,amount,due_on,party) values('${uid}','paid',40000000,current_date+2,'صاحبخانه')`);
await A.s("Network.enable");
for (const page of ["/app", "/app/accounts", "/app/cheques", "/app/reports", "/app/settings"]) {
  await A.go(page);
  await A.s("Network.emulateNetworkConditions", { offline: false, latency: 500, downloadThroughput: -1, uploadThroughput: -1 });
  await A.ev("window.__old=1");
  await A.s("Page.navigate", { url: "http://localhost:3987" + page });
  await A.until("!window.__old&&document.querySelector('.content > .skeleton')");
  const film = await A.ev(`const frames=[];const end=Date.now()+4000;let gone=0;
    while(Date.now()<end&&(!gone||Date.now()-gone<500)){const busy=!!document.querySelector('[aria-busy=true]');if(!busy&&!gone)gone=Date.now();const boxes=[...document.querySelectorAll('.content > *')];const second=boxes[1]?.classList.contains('skeleton')?boxes[1].firstElementChild:boxes[1];
      frames.push({busy,low:Math.min(...boxes.map(e=>+getComputedStyle(e).opacity)),top:Math.round((second?.classList.contains('overview')?second.firstElementChild:second)?.getBoundingClientRect().top)});await new Promise(r=>requestAnimationFrame(r));}
    return frames`);
  await A.s("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const shown = film.findIndex((frame) => frame.low > 0.95);
  const after = film.slice(shown);
  ok(`${page} never blinks`, shown >= 0 && after.some((frame) => !frame.busy) && Math.min(...after.map((frame) => frame.low)) >= 0.35, String(Math.min(...after.map((frame) => frame.low))));
  const tops = after.map((frame) => frame.top);
  ok(`${page} stays where it was`, Math.max(...tops) - Math.min(...tops) <= 2, `${Math.min(...tops)}–${Math.max(...tops)}`);
}
A.close();
done();
