const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
process.env.TZ = 'America/New_York';

function loader(overrides = {}) {
  const cache = {};
  return function load(file) {
    file = path.resolve(file);
    if (cache[file]) return cache[file];
    const output = cache[file] = {};
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText;
    const request = name => overrides[name] ?? load(path.resolve(path.dirname(file), name) + '.ts');
    new Function('require', 'exports', code)(request, output);
    return output;
  };
}
const { planBillReminders, createBillReminderQueue, BILL_REMINDER_PREFIX } = loader()('src/lib/bill-reminder-plan.ts');
const { setBillRepeat, markBillPaid } = loader()('src/lib/bills.ts');
const bill = (id, dueDate) => ({ id, name: id, amount: 40, dueDate });
const now = new Date('2027-03-12T08:00:00-05:00');

test('one-off bills get grouped before/on-due reminders without exposing names or amounts', () => {
  const items = [bill('Private medical bill', '2027-03-14'), bill('Rent', '2027-03-14'), bill('Phone', '2027-03-13')];
  const original = JSON.stringify(items);
  const reminders = planBillReminders(items, now);
  assert.deepEqual(reminders.map(r => r.day), ['2027-03-12', '2027-03-13', '2027-03-14']);
  assert.match(reminders[1].body, /1 bill due today. 2 bills due tomorrow/);
  assert.match(reminders[2].body, /2 bills due today/);
  for (const r of reminders) { assert.doesNotMatch(r.body, /Private|Rent|Phone|40/); assert.match(r.body, /Mark paid in Plan/); }
  assert.equal(JSON.stringify(items), original);
});

test('local 9 AM survives DST, expired reminders are skipped, and capacity is bounded', () => {
  const reminders = planBillReminders([bill('a', '2027-03-14')], now);
  assert.equal(reminders[0].date.toISOString(), '2027-03-13T14:00:00.000Z');
  assert.equal(reminders[1].date.toISOString(), '2027-03-14T13:00:00.000Z');
  const afterNine = planBillReminders([bill('a', '2027-03-14')], new Date('2027-03-13T10:00:00-05:00'));
  assert.deepEqual(afterNine.map(r => r.day), ['2027-03-14']);
  assert.deepEqual(planBillReminders([bill('late', '2027-03-01')], now), []);
  const weekly = setBillRepeat(bill('repeat', '2027-03-14'), 'weekly');
  assert.equal(planBillReminders([weekly], now).length, 48);
});

test('recurrences keep their anchors and marking paid removes only the paid occurrence', () => {
  const monthly = setBillRepeat(bill('rent', '2027-01-31'), 'monthly');
  const before = planBillReminders([monthly], new Date('2027-01-29T08:00:00-05:00'));
  for (const day of ['2027-01-30','2027-01-31','2027-02-27','2027-02-28','2027-03-30','2027-03-31']) {
    assert.ok(before.some(r => r.day === day), day);
  }
  const after = planBillReminders(markBillPaid([monthly], 'rent', 'feb'), new Date('2027-01-29T08:00:00-05:00'));
  assert.ok(!after.some(r => r.day === '2027-01-30' || r.day === '2027-01-31'));
  assert.ok(after.some(r => r.day === '2027-02-28'));
  assert.deepEqual(planBillReminders(markBillPaid([bill('once','2027-03-14')], 'once', 'gone'), now), []);
});

function port() {
  const scheduled = new Map(), calls = [];
  return { scheduled, calls,
    list: async () => [...scheduled.values()],
    cancel: async id => { calls.push(['cancel', id]); scheduled.delete(id); },
    schedule: async r => { calls.push(['schedule', r.identifier]); scheduled.set(r.identifier, { identifier:r.identifier,content:{data:{signature:r.signature}} }); },
  };
}

test('schedule reconciliation is idempotent, removes edited/deleted bills, and preserves other notifications', async () => {
  const p = port(), queue = createBillReminderQueue(p);
  p.scheduled.set('savings-reminder-a', {identifier:'savings-reminder-a', content:{}});
  const reminders = planBillReminders([bill('once','2027-03-14')], now);
  await queue.sync('a', reminders, () => true);
  const count = p.calls.length;
  await queue.sync('a', reminders, () => true); assert.equal(p.calls.length, count);
  await queue.sync('a', planBillReminders([bill('once','2027-03-16')], now), () => true);
  assert.ok(!p.scheduled.has(`${BILL_REMINDER_PREFIX}a:2027-03-14`));
  await queue.sync('a', [], () => true);
  assert.deepEqual([...p.scheduled.keys()], ['savings-reminder-a']);
});

test('account changes/sign-out and stale asynchronous schedules cannot leave old reminders behind', async () => {
  const p=port(), queue=createBillReminderQueue(p), reminders=planBillReminders([bill('x','2027-03-14')],now);
  await queue.sync('a',reminders,()=>true);
  await Promise.all([queue.clear('a'),queue.sync('b',reminders,()=>true)]);
  assert.ok([...p.scheduled.keys()].every(id=>id.startsWith(`${BILL_REMINDER_PREFIX}b:`)));
  await queue.clear('a');assert.equal(p.scheduled.size,reminders.length);
  let active=true;
  const original=p.schedule;
  p.schedule=async r=>{await original(r);active=false;};
  await queue.sync('c',reminders,()=>active);
  assert.equal(p.scheduled.size,0);
});

test('scheduler leaves room for existing notifications and recovers from a failed OS request', async () => {
  const p=port(), queue=createBillReminderQueue(p);
  for(let i=0;i<59;i++)p.scheduled.set('other-'+i,{identifier:'other-'+i,content:{}});
  const reminders=planBillReminders([bill('x','2027-03-14')],now);
  const original=p.schedule;let fail=true;
  p.schedule=async r=>{if(fail){fail=false;throw Error('OS scheduling failed');}return original(r);};
  await assert.rejects(queue.sync('a',reminders,()=>true));
  await queue.sync('a',reminders,()=>true);
  assert.equal(p.scheduled.size,60);
});

// Exercise the native hook with mocked device APIs; physical delivery still needs a phone.
function hookRuntime() {
  let active;
  const react = {
    useState(initial) {const h=active,i=h.cursor++;if(!(i in h.slots))h.slots[i]=typeof initial==='function'?initial():initial;
      return [h.slots[i],value=>{const next=typeof value==='function'?value(h.slots[i]):value;if(!Object.is(next,h.slots[i])){h.slots[i]=next;h.dirty=true;}}];},
    useRef(initial){const h=active,i=h.cursor++;return h.slots[i]??={current:initial};},
    useEffect(fn,deps){const h=active,i=h.cursor++,old=h.slots[i];if(!old||deps.some((x,n)=>!Object.is(x,old.deps[n])))h.effects.push(()=>{old?.cleanup?.();h.slots[i]={deps,cleanup:fn()};});},
  };
  return {react, mount(fn) {
    const h={slots:[],cursor:0,effects:[],dirty:false,value:null};
    h.render=()=>{active=h;h.cursor=0;h.dirty=false;h.effects=[];h.value=fn();h.effects.forEach(f=>f());};
    h.flush=async()=>{for(let i=0;i<30;i++){await new Promise(setImmediate);if(h.dirty)h.render();}};
    h.unmount=()=>h.slots.forEach(s=>s?.cleanup?.());h.render();return h;
  }};
}
function nativeFixture(platform = 'ios') {
  const runtime=hookRuntime(), storage=new Map(), scheduled=new Map(), responses=new Set(), events=new Set(), routes=[];
  const channels=[];
  let permission={granted:false}, requested=0, grantOnRequest=true, last=null;
  const notifications={
    setNotificationHandler(){}, SchedulableTriggerInputTypes:{DATE:'date'}, AndroidImportance:{DEFAULT:3},
    IosAuthorizationStatus:{AUTHORIZED:2,PROVISIONAL:3,EPHEMERAL:4},
    getAllScheduledNotificationsAsync:async()=>[...scheduled.values()],
    cancelScheduledNotificationAsync:async id=>{scheduled.delete(id);},
    scheduleNotificationAsync:async r=>{scheduled.set(r.identifier,r);return r.identifier;},
    setNotificationChannelAsync:async name=>{channels.push(name);},getPermissionsAsync:async()=>permission,
    requestPermissionsAsync:async()=>{if(platform==='android')assert.ok(channels.includes('bills'));requested++;permission={granted:grantOnRequest};return permission;},
    addNotificationResponseReceivedListener:fn=>{responses.add(fn);return {remove:()=>responses.delete(fn)};},
    getLastNotificationResponse:()=>last, clearLastNotificationResponseAsync:async()=>{last=null;},
  };
  const router={push:value=>routes.push(value)};
  const load=loader({react:runtime.react,'@react-native-async-storage/async-storage':{__esModule:true,default:{getItem:async key=>storage.get(key)??null,setItem:async(key,value)=>storage.set(key,value)}},
    'expo-notifications':notifications,'expo-router':{useRouter:()=>router},
    'react-native':{Platform:{OS:platform},Linking:{openSettings:async()=>{}},AppState:{addEventListener:(_,fn)=>{events.add(fn);return {remove:()=>events.delete(fn)};}}}});
  const {useBillReminders}=load('src/lib/bill-reminders.native.ts');
  const date=new Date();date.setDate(date.getDate()+2);
  const due=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  let bills=[bill('x',due)];
  const h=runtime.mount(()=>useBillReminders('a',bills,'day'));
  return {h,storage,scheduled,responses,events,routes,channels,get requested(){return requested;},
    deny(){grantOnRequest=false;permission={granted:false};},provisional(){permission={granted:false,ios:{status:3}};},
    setBills(value){bills=value;h.render();}};
}

test('native reminders are opt-in, handle denied/provisional permission, persist per account, and clean up on sign-out', async () => {
  const f=nativeFixture();await f.h.flush();assert.equal(f.requested,0);assert.equal(f.scheduled.size,0);
  f.deny();await f.h.value.toggle();await f.h.flush();assert.equal(f.h.value.enabled,false);assert.equal(f.h.value.needsSettings,true);assert.equal(f.scheduled.size,0);
  f.provisional();await f.h.value.toggle();await f.h.flush();assert.equal(f.h.value.enabled,true);assert.ok(f.scheduled.size>0);assert.equal(f.storage.get('bill-reminders:a'),'true');
  await f.h.value.toggle();await f.h.flush();assert.equal(f.scheduled.size,0);assert.equal(f.storage.get('bill-reminders:a'),'false');
  await f.h.value.toggle();await f.h.flush();assert.ok(f.scheduled.size>0);
  f.h.unmount();await f.h.flush();assert.equal(f.scheduled.size,0);assert.equal(f.responses.size,0);assert.equal(f.events.size,0);
});

test('notification taps open bills only for the matching signed-in account and permission revocation removes schedules', async () => {
  const f=nativeFixture();await f.h.flush();await f.h.value.toggle();await f.h.flush();assert.ok(f.scheduled.size>0);
  const handler=[...f.responses][0];
  handler({notification:{request:{content:{data:{type:'bill_reminder',userId:'other'}}}}});assert.equal(f.routes.length,0);
  handler({notification:{request:{content:{data:{type:'bill_reminder',userId:'a'}}}}});assert.deepEqual(f.routes,[{pathname:'/plan',params:{section:'bills'}}]);
  f.deny();for(const listener of f.events)listener('active');await f.h.flush();
  assert.equal(f.h.value.enabled,false);assert.equal(f.scheduled.size,0);assert.equal(f.storage.get('bill-reminders:a'),'false');assert.equal(f.h.value.needsSettings,true);assert.match(f.h.value.error,/Allow notifications/);
  f.h.unmount();await f.h.flush();
});


test('Android creates the channel before requesting permission and uses best-effort local reminders', async () => {
  const f=nativeFixture('android');await f.h.flush();assert.equal(f.channels.length,0);
  await f.h.value.toggle();await f.h.flush();assert.ok(f.channels.includes('bills'));assert.equal(f.requested,1);
  assert.ok(f.scheduled.size>0);
  for(const reminder of f.scheduled.values()) {
    assert.equal(reminder.trigger.channelId,'bills');assert.equal(reminder.trigger.delivery,'bestEffort');
  }
  f.h.unmount();await f.h.flush();assert.equal(f.scheduled.size,0);
});
