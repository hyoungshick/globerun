"""CloudSave QA with a mocked Firebase SDK: sign-in merges local + cloud progress and writes back, and what happens
while a write is on its way (road time, rams) is in the cloud before a sign-out is let through."""
import os, json
from playwright.sync_api import sync_playwright
BASE = os.environ.get('GLOBERUN_URL', 'http://127.0.0.1:8080/index.html')
APP = "export function initializeApp(c){ window.__fbCfg=c; return {c}; }"
AUTH = """
let cb=null; export function getAuth(){ return {}; }
export class GoogleAuthProvider { setCustomParameters(){} }
export function onAuthStateChanged(a,f){ cb=f; setTimeout(()=>f(null),10); }
export function getRedirectResult(){ return Promise.resolve(null); }
export async function signInWithPopup(){ window.__signedIn=1; const u={uid:'u1',displayName:'Hyoungshick Kim'}; setTimeout(()=>cb(u),20); return {user:u}; }
export async function signInWithRedirect(){}
export async function signOut(){ setTimeout(()=>cb(null),10); }
"""
FS = """
window.__fsStore = window.__fsStore || {'players/u1': {cleared:{'paris-eiffel':true}, records:{'seoul-yeouido':30.5,'paris-eiffel':41.2}, training:true}};
window.__fsWrites = [];
export function getFirestore(){ return {}; }
export function doc(db,col,id){ return col+'/'+id; }
export async function getDoc(ref){ const d=window.__fsStore[ref]; return {exists:()=>!!d, data:()=>d}; }
export async function setDoc(ref,data,opt){ window.__fsWrites.push(JSON.parse(JSON.stringify(data))); window.__fsStore[ref]=Object.assign({}, window.__fsStore[ref]||{}, data); }
// The game reads and writes inside one transaction. __fsDelay holds the commit back like a slow network.
export async function runTransaction(db, fn){
  let set=null; const out=await fn({ get: getDoc, set(ref,data){ set=[ref,JSON.parse(JSON.stringify(data))]; } });
  await new Promise(r=>setTimeout(r, window.__fsDelay||0));
  if (set) { window.__fsWrites.push(set[1]); window.__fsStore[set[0]]=set[1]; }
  return out;
}
export function serverTimestamp(){ return 'TS'; }
"""
CFG = "window.GLOBERUN_FIREBASE = {apiKey:'x', authDomain:'x.firebaseapp.com', projectId:'x', appId:'1'};"
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    js = lambda body: {'status': 200, 'content_type': 'text/javascript', 'body': body, 'headers': {'Access-Control-Allow-Origin': '*'}}
    pg.route('**/firebasejs/**/firebase-app.js', lambda r: r.fulfill(**js(APP)))
    pg.route('**/firebasejs/**/firebase-auth.js', lambda r: r.fulfill(**js(AUTH)))
    pg.route('**/firebasejs/**/firebase-firestore.js', lambda r: r.fulfill(**js(FS)))
    pg.route('**/firebase-config.js', lambda r: r.fulfill(**js(CFG)))
    pg.goto(BASE + '?notitle&gfx=low'); pg.wait_for_timeout(3500)
    pg.evaluate("localStorage.removeItem('globerun_training_v1'); app.clearedRegions={'seoul-yeouido':true}; app.records={'seoul-yeouido':28.0,'paris-eiffel':0}; savePbRecords();")
    r = {'btnVisible': pg.evaluate("!document.getElementById('cloudLoginBtn').classList.contains('hidden')"), 'label0': pg.evaluate("document.getElementById('cloudLoginLabel').textContent")}
    pg.click('#cloudLoginBtn'); pg.wait_for_timeout(1500)
    r.update(pg.evaluate("""({state: CloudSave.state, label: document.getElementById('cloudLoginLabel').textContent,
      cleared: Object.keys(app.clearedRegions).sort(), records: app.records, training: localStorage.getItem('globerun_training_v1'),
      writes: window.__fsWrites.length, lastWrite: window.__fsWrites[window.__fsWrites.length-1]})"""))
    # a later local change is pushed after the debounce
    pg.evaluate("app.clearedRegions['tokyo-minato']=true; savePbRecords();")
    pg.wait_for_timeout(3500)
    r['afterChangeWrites'] = pg.evaluate("window.__fsWrites.length")
    r['cloudHasTokyo'] = pg.evaluate("!!window.__fsStore['players/u1'].cleared['tokyo-minato']")
    # rams counted after the snapshot left, before the commit came back, then the player signs out
    pg.evaluate("""() => { window.__fsDelay = 600; const n = Journey.snapshot().rams; window.__rams0 = n;
      Journey.ram(); Journey.ram(); window.__out = CloudSave.signOut();
      setTimeout(() => { Journey.ram(); Journey.ram(); Journey.ram(); }, 250); }""")
    pg.evaluate("window.__out"); pg.wait_for_function("CloudSave.state === 'out'", timeout=8000)
    r.update(pg.evaluate("""({afterSignOut: CloudSave.state, ramsBefore: window.__rams0, ramsCloud: window.__fsStore['players/u1'].journey.rams,
      ramsLocal: Journey.snapshot().rams})"""))
    os.makedirs('/tmp/flow', exist_ok=True); pg.screenshot(path='/tmp/flow/cloud.png')
    pg.reload(); pg.wait_for_timeout(3500)
    r['ramsReload'] = pg.evaluate("Journey.snapshot().rams")
    b.close()
print(json.dumps(r, ensure_ascii=False, indent=1))
want = r['ramsBefore'] + 5
print(json.dumps({'checks': {
    'login_button_shown': r['btnVisible'], 'signed_in_and_synced': r['state'] == 'synced',
    'cities_of_both_sides': r['cleared'] == ['paris-eiffel', 'seoul-yeouido'],
    'faster_record_kept': r['records'].get('seoul-yeouido') == 28 and r['records'].get('paris-eiffel') == 41.2,
    'written_back': r['writes'] >= 1, 'later_change_reaches_cloud': r['cloudHasTokyo'],
    'signed_out': r['afterSignOut'] == 'out',
    'activity_during_the_write_is_in_the_cloud': r['ramsCloud'] == want,
    'and_on_the_device': r['ramsLocal'] == want and r['ramsReload'] == want,
    'no_page_errors': not errs}, 'errors': errs[:5]}, ensure_ascii=False))
