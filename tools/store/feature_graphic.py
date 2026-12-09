import sys
from playwright.sync_api import sync_playwright
CFG = sys.argv[1] if len(sys.argv)>1 else ''
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_page(viewport={'width':1024,'height':500}, device_scale_factor=2); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:8080/index.html?notitle&gfx=high'); pg.wait_for_timeout(5500)
    pg.add_style_tag(content="""
      body > *:not(#fg) { display:none !important; }
      #fg { position:fixed; inset:0; z-index:99999; overflow:hidden; }
      #fg canvas { position:absolute; inset:0; width:1024px; height:500px; }
      #fg .logo { position:absolute; left:0; right:0; top:96px; text-align:center; font-family:'Black Han Sans','Arial Black',sans-serif; font-size:132px; line-height:.86; letter-spacing:.02em;
        background: linear-gradient(180deg,#fff7d6 0%,#fde047 38%,#f59e0b 62%,#b45309 100%); -webkit-background-clip:text; background-clip:text; color:transparent;
        filter: drop-shadow(0 7px 0 #431407) drop-shadow(0 0 30px rgba(245,158,11,.6)); }
      #fg .rib { position:absolute; left:50%; top:345px; transform:translateX(-50%); padding:6px 26px 8px; border-radius:14px; font-family:'Black Han Sans',sans-serif; font-size:27px; letter-spacing:.08em; color:#fff;
        background: linear-gradient(180deg,#f43f5e,#be123c); box-shadow: 0 5px 0 #7f1d1d, 0 8px 18px rgba(0,0,0,.35), inset 0 2px 0 rgba(255,255,255,.35); text-shadow:0 2px 0 #7f1d1d; white-space:nowrap; }
      #fg .tag { position:absolute; left:0; right:0; top:372px; text-align:center; color:#fff; font-family:'Black Han Sans',sans-serif; font-size:26px; letter-spacing:.12em;
        text-shadow: 0 3px 0 #1e1b4b, 0 0 14px rgba(56,189,248,.9); }
    """)
    pg.evaluate("""async () => {
      const W=2048,H=1000;
      const host=document.createElement('div'); host.id='fg'; document.body.appendChild(host);
      const cv=document.createElement('canvas'); cv.width=W; cv.height=H; host.appendChild(cv);
      const r=new THREE.WebGLRenderer({canvas:cv,antialias:true,preserveDrawingBuffer:true});
      
      // vivid background: violet-blue with a cyan glow behind the globe and sun rays
      const bg=document.createElement('canvas'); bg.width=1024; bg.height=500; const g=bg.getContext('2d');
      const lg=g.createLinearGradient(0,0,0,500); lg.addColorStop(0,'#1e1b6b'); lg.addColorStop(.55,'#3b2bb0'); lg.addColorStop(1,'#0e7490'); g.fillStyle=lg; g.fillRect(0,0,1024,500);
      g.save(); g.translate(512,300);
      for(let i=0;i<24;i++){ g.rotate(Math.PI*2/24); g.fillStyle= i%2? 'rgba(255,255,255,0.05)':'rgba(125,211,252,0.07)'; g.beginPath(); g.moveTo(0,0); g.lineTo(900,-70); g.lineTo(900,70); g.closePath(); g.fill(); }
      g.restore();
      const rg=g.createRadialGradient(512,300,40,512,300,420); rg.addColorStop(0,'rgba(125,211,252,.55)'); rg.addColorStop(1,'rgba(125,211,252,0)'); g.fillStyle=rg; g.fillRect(0,0,1024,500);
      for(let i=0;i<140;i++){ g.fillStyle='rgba(255,255,255,'+(0.3+Math.random()*0.6)+')'; const s=Math.random()*2+0.5; g.fillRect(Math.random()*1024,Math.random()*500,s,s); }
      const sc=new THREE.Scene(); const bt=new THREE.CanvasTexture(bg); sc.background=bt;
      sc.add(new THREE.HemisphereLight(0xffffff,0x334466,1.1));
      const sun=new THREE.DirectionalLight(0xffffff,1.25); sun.position.set(4,6,8); sc.add(sun);
      const rim=new THREE.DirectionalLight(0x67e8f9,1.0); rim.position.set(-6,3,-4); sc.add(rim);
      const cam=new THREE.PerspectiveCamera(32,W/H,0.1,500); cam.position.set(0,0,30); cam.lookAt(0,0,0);
      // globe
      const globe=globeGroup.clone(true); globe.children.filter(c=>c.isPoints).forEach(c=>globe.remove(c));
      globe.position.set(0,-7.5,-14); globe.scale.setScalar(0.5); globe.rotation.set(0.5,-2.25,0); sc.add(globe);
      // hero on the car, charging in from the left
      mountMeshes && Object.keys(mountMeshes).forEach(k => { if (mountMeshes[k]) mountMeshes[k].visible = (k === 'car'); });
      const hero=playerRoot.clone(true); hero.visible=true; hero.traverse(o=>{ if(o.name==='car'||o===hero) o.visible=true; });
      window.__dbg=['hero kids '+hero.children.map(c=>c.type+':'+c.visible).join(',')]; hero.position.set(-11.0,-5.0,2); hero.scale.set(-2.45,2.45,2.45); hero.rotation.set(0.12,0.95,0); sc.add(hero);
      // monsters running off to the right
      const pick=['shanghai-bund','london-westminster','cairo-giza','seoul-gwanghwamun'];
      const spots=[[11.6,-3.6,0,0.85,-0.55],[16.5,4.4,-9,0.75,-0.7],[-13.5,5.4,-9,0.62,0.6],[6.5,8.4,-20,0.5,-0.3]];
      pick.forEach((id,i)=>{ try{ const city=GLOBE_CITIES.find(c=>c.id===id); const spec=getEffectiveBossSpec(city); const m=CityBossFactory.buildBoss3D(spec);
        const ud=m.userData||{}; ['bossSkyPillar','bossSkyCore','bossArrow'].forEach(k=>{ if(ud[k]) ud[k].visible=false; });
        const bb=new THREE.Box3(); m.updateMatrixWorld(true); m.traverse(o=>{ if(o.isMesh){ let v=true,q=o; while(q){ if(!q.visible) v=false; q=q.parent; } if(v){ o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } } }); const h=bb.max.y-bb.min.y||1; const sz=spots[i][3]*7/h; m.scale.multiplyScalar(sz);
        m.traverse(o=>{ if(o.isMesh && o.geometry && /Ring|Circle/.test(o.geometry.type)) o.visible=false; }); m.position.set(spots[i][0],spots[i][1],spots[i][2]); m.rotation.y=spots[i][4]; sc.add(m); window.__dbg=(window.__dbg||[]).concat([id+':'+h.toFixed(1)]); }catch(e){ window.__dbg=(window.__dbg||[]).concat([id+' ERR '+e.message]); } });
      const stMat=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.55});
      for(let i=0;i<9;i++){ const st=new THREE.Mesh(new THREE.PlaneGeometry(4+Math.random()*5,0.09),stMat); st.position.set(-19-Math.random()*3,-5.5+Math.random()*4.2,1.5); st.rotation.z=0.18; sc.add(st); }
      // flying debris cubes and sparks
      const cols=[0xfacc15,0xf97316,0x22d3ee,0xa3e635,0xf472b6,0xffffff];
      for(let i=0;i<26;i++){ const s=0.25+Math.random()*0.5; const cb=new THREE.Mesh(new THREE.BoxGeometry(s,s,s), new THREE.MeshStandardMaterial({color:cols[i%cols.length],roughness:.4,metalness:.1}));
        const a=Math.random()*Math.PI*2, d=6+Math.random()*12; cb.position.set(Math.cos(a)*d*1.4, Math.sin(a)*d*0.55+1, -2-Math.random()*8); cb.rotation.set(Math.random()*3,Math.random()*3,0); sc.add(cb); }
      window.__fg={sc,cam,r,globe};
      r.render(sc,cam);
      const logo=document.createElement('div'); logo.className='logo'; logo.innerHTML='GLOBE<br>RUN'; host.appendChild(logo); const rb=document.createElement('div'); rb.className='rib'; rb.textContent='몬스터 추격 레이싱'; host.appendChild(rb);
    }""")
    pg.wait_for_timeout(1500); pg.screenshot(path='/tmp/feature_graphic_2x.png'); print(errs[:3])
    print(pg.evaluate('window.__dbg')); print(pg.evaluate("(()=>{const bb=new THREE.Box3().setFromObject(globeGroup); return [bb.min.toArray(),bb.max.toArray()]})()"))
    b.close()
