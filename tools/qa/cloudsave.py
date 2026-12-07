"""CloudSave QA with a mocked Firebase SDK: sign-in merges local + cloud progress and writes back."""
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
    pg.click('#cloudLoginBtn'); pg.wait_for_timeout(300); pg.click('#cloudLoginBtn'); pg.wait_for_timeout(800)
    r['afterSignOut'] = pg.evaluate("CloudSave.state")
    pg.screenshot(path='/tmp/flow/cloud.png')
    b.close()
print(json.dumps(r, ensure_ascii=False, indent=1)); print('errors', errs[:5])
