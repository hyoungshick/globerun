// node --test tools/qa/unit/cloud_reconnect.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {vm,src} = require('../lib/save_fixture.cjs');
const {element} = require('../lib/game_fixture.cjs');

// Keep the actual init, auth and lifecycle entry points. Only replace the
// browser's module loader so each SDK failure can be injected deterministically.
function boot({configured=true, online=true}={}) {
  const window = element(), document = element(), disk = new Map();
  if (configured) window.GLOBERUN_FIREBASE = {apiKey:'test',projectId:'test',authDomain:'test'};
  const state = {window, document, navigator:{onLine:online}, observers:[], imports:[], saves:0,
    console:{warn(){}}, performance, setTimeout, clearTimeout,
    app:{lang:'en'}, localStorage:{getItem:k=>disk.get(k)??null,setItem:(k,v)=>disk.set(k,v),removeItem:k=>disk.delete(k)}};
  document.getElementById = () => null;
  state.loadModule = async url => {
    state.imports.push(url);
    if (state.hold) await state.hold;
    if (!state.navigator.onLine || (state.fail && url.includes(state.fail))) throw Error('network');
    return {initializeApp:()=>({}), getAuth:()=>({}), getFirestore:()=>({}),
      getRedirectResult:async()=>null, onAuthStateChanged:(_,fn)=>state.observers.push(fn)};
  };
  const code = src('05h_cloud_save').replace(/\bimport\(/g,'loadModule(');
  Object.assign(state,vm.runInNewContext(code+'\n;({cloud:CloudSave, lock:TabLock})',state));
  state.cloud.flush = async () => { state.saves++; };
  state.connect = () => { state.navigator.onLine=true; window.fire('online'); };
  return state;
}
const settle = () => new Promise(resolve=>setImmediate(resolve));

for (const failure of ['offline','firebase-app','firebase-auth','firebase-firestore']) {
  test('SDK resumes after '+failure+' without reloading or duplicating observers',async()=>{
    const s = boot({online:failure!=='offline'});
    s.fail = failure;
    await s.cloud.init();
    assert.equal(s.cloud.ready,false);
    s.fail = null;
    s.connect(); s.connect();
    await settle();
    assert.equal(s.cloud.ready,true);
    assert.equal(s.cloud.lastErr,'');
    const n = s.imports.length;
    s.connect();
    await settle();
    assert.equal(s.imports.length,n);
    assert.equal(s.observers.length,1);
    s.window.fire('pagehide');
    assert.equal(s.saves,1);
  });
}

test('a connection returning during a failed import gets one retry',async()=>{
  const s = boot();
  let release;
  s.hold = new Promise(r=>{release=r;});
  const load = s.cloud.init();
  s.connect(); s.connect();
  s.fail = 'firebase-firestore';
  release();
  // Fail only the original request.
  await Promise.resolve();
  s.fail = null;
  await load;
  await settle();
  assert.equal(s.cloud.ready,true);
  assert.equal(s.observers.length,1);
  assert.ok(s.imports.length<=6);
});

test('a delayed SDK cannot bind an observer after the tab loses ownership',async()=>{
  const s=boot();
  let release;
  s.hold = new Promise(r=>{release=r;});
  const load=s.cloud.init();
  s.lock.check=()=>false;
  release();
  await load;
  s.connect();
  await settle();
  assert.equal(s.observers.length,0);
});

test('no configuration keeps local pagehide active and never fetches SDK',async()=>{
  const s=boot({configured:false});
  await s.cloud.init();
  s.connect(); s.window.fire('pagehide');
  assert.equal(s.saves,1);
  assert.equal(s.imports.length,0);
});

test('explicit sign-in after a transient SDK error reconnects without a background popup',async()=>{
  const s=boot();
  s.fail='firebase-auth';
  await s.cloud.init();
  s.fail=null;
  await s.cloud.signIn();
  assert.equal(s.cloud.ready,true);
  assert.equal(s.observers.length,1);
});
