#!/usr/bin/env python3
"""Cuts and shapes the recorded effects in assets/sfx (fireworks, blows, weather, birds, aircraft...).
Usage: prepare-recorded-sfx.py SRC_DIR OUT_DIR   (needs numpy, scipy, soundfile, ffmpeg)
SRC_DIR holds the source recordings as 44.1 kHz WAV files under the names L() asks for. Where each one
comes from, and its licence, is in assets/sfx/CREDITS.md. Only CC0, public domain and CC BY recordings
are used: a share-alike or GPL sound may not go into this folder.
"""
import numpy as np, soundfile as sf, scipy.signal as ss, subprocess, os, sys
SR=44100; SRC=sys.argv[1]; OUT=sys.argv[2]; os.makedirs(OUT,exist_ok=True); rng=np.random.default_rng(5)
def L(n,a=0,b=None):
    x,sr=sf.read(f'{SRC}/{n}.wav'); x=x.mean(1) if x.ndim>1 else x
    x=x[int(a*sr):int(b*sr) if b else None]; return x-x.mean()
def flt(x,f,t,o=3): return ss.sosfilt(ss.butter(o,f,t,fs=SR,output='sos'),x)
lp=lambda x,f,o=3:flt(x,f,'low',o); hp=lambda x,f,o=3:flt(x,f,'high',o)
def rate(x,r):   # play at another speed; r may change over the sound
    if np.isscalar(r): p=np.arange(0,len(x)-1,r)
    else:
        n=int(len(x)/np.mean(r)*1.3); rr=np.interp(np.linspace(0,1,n),np.linspace(0,1,len(r)),r); p=np.cumsum(rr); p=p[p<len(x)-1]
    return np.interp(p,np.arange(len(x)),x)
def fade(x,a=.003,b=.05):
    x=x.copy(); n=max(1,int(a*SR)); m=max(1,int(b*SR)); x[:n]*=np.linspace(0,1,n); x[-m:]*=np.linspace(1,0,m)**1.5; return x
def mix(*ps):    # (sound, start seconds, gain)
    n=max(int(t*SR)+len(x) for x,t,g in ps); y=np.zeros(n)
    for x,t,g in ps: i=int(t*SR); y[i:i+len(x)]+=x*g
    return y
def pk(x): return x/max(1e-9,abs(x).max())
def soft(x,d=1.6): return np.tanh(pk(x)*d)/np.tanh(d)
def save(n,x,loop=False,q='96k',peak=.89):
    x=pk(x)*peak
    if loop: p=int(.1*SR); x=np.concatenate([x[-p:],x,x[:p]])
    sf.write(f'{OUT}/{n}.wav',x,SR,subtype='PCM_16')
    subprocess.run(['ffmpeg','-v','error','-y','-i',f'{OUT}/{n}.wav','-c:a','libmp3lame','-b:a',q,'-ac','1',f'{OUT}/{n}.mp3'],check=True)
    d.append((n,len(x)/SR,os.path.getsize(f'{OUT}/{n}.mp3')))
def ring(x,body,xf=.6):   # a piece that runs into its own start
    n=int(body*SR); f=int(xf*SR); y=x[:n].copy(); k=np.linspace(0,1,f); y[:f]=y[:f]*np.sqrt(k)+x[n:n+f]*np.sqrt(1-k); return y
d=[]
# --- fireworks: single bursts cut from a recorded show, each given the low thump a phone recorder loses
fw=L('fwshow'); boom=lp(L('Boom-Low-Distant',0,1.4),240)
e=np.convolve(fw**2,np.ones(220)/220,'same')**.5; on=[]; i=int(3.0*SR)
while i<len(fw)-2000:
    if e[i]>4.0*e[max(0,i-4000):i-600].mean()+.05 and e[i]>.22: on.append(i-300); i+=int(.3*SR)
    else: i+=60
print('bursts at',[round(o/SR,2) for o in on])
cut=[]
for a,b in zip(on,on[1:]+[len(fw)]): 
    if (b-a)/SR>.3: cut.append(fw[a:min(b,a+int(1.5*SR))])
cut=sorted(cut,key=len,reverse=True)[:4]
fire=L('Detail-Fire-Crackles'); fe=np.convolve(abs(hp(fire,900)),np.ones(60)/60,'same'); th=fe.mean()*5; pops=[]; i=0
while i<len(fire)-3000:
    if fe[i]>th: pops.append(fade(hp(fire[i-80:i+1400],700),.0005,.012)); i+=2500
    else: i+=40
print('pops',len(pops))
def crackle(sec,n):
    y=np.zeros(int((sec+.1)*SR))
    for _ in range(n):
        p=pk(rate(pops[rng.integers(len(pops))],rng.uniform(1.1,2.1))); t=rng.beta(1.6,2.2)*sec; i=int(t*SR); y[i:i+len(p)]+=(p*rng.uniform(.15,1))[:len(y)-i]
    return y
for k,c in enumerate(cut):
    save(f'fw_burst_{k}',soft(mix((fade(pk(c),.001,.35),0,1),(fade(pk(boom),.002,.5),0,.75),(crackle(1.3,34 if k%2 else 12),.32,.3)),1.5))
save('fw_crackle',crackle(1.5,85)); save('fw_launch',fade(hp(L('fwshow',1.5,3.05),700),.25,.12))
save('fw_finale',soft(mix((fade(pk(L('fwshow',4.62)),.004,.6),0,1),(pk(boom),.02,.6),(pk(boom),1.3,.5),(pk(boom),2.45,.6),(crackle(3,90),.6,.3)),1.4))
# --- blows
save('blast_0',soft(mix((fade(L('cexp0')),0,1),(pk(boom),0,.8)),1.5)); save('blast_1',soft(mix((fade(L('cexp3')),0,1),(pk(boom),.01,.7)),1.5)); save('blast_2',soft(mix((fade(L('tnt')),0,1),(pk(boom),0,.9)),1.4))
save('rubble_0',fade(L('Rubble-Debris-Crash',0,3.0),.002,.8)); save('cineboom',fade(L('misc_cineboom',1.05,6.6),.01,1.6))
save('metal_real_0',fade(L('Metal-Hit'),.0005,.1)); save('metal_real_1',fade(rate(L('Metal-Hit'),.72),.0005,.1)); s=L('Door-Metal-Slam'); save('metal_slam',fade(s[int(.03*SR):int(.5*SR)],.002,.12)); 
g=L('Glass-Break-Bottle'); save('glass_real_0',fade(g[int(.47*SR):int(1.7*SR)],.001,.3)); save('glass_real_1',fade(rate(g[int(.47*SR):int(1.7*SR)],1.28),.001,.25))
w=L('Wood-Crack'); save('wood_0',fade(w[int(.07*SR):int(.62*SR)],.001,.12)); save('wood_1',fade(w[int(1.3*SR):int(1.95*SR)],.001,.15))
save('splash_big',fade(L('splash1'),.004,.5)[:int(2.4*SR)]); sp=L('splash2'); save('splash_small',fade(sp[:int(1.3*SR)],.004,.4))
save('roar_0',fade(L('roar',.05,1.9),.01,.3)); save('roar_1',fade(rate(L('kraken',0,2.6),.86),.02,.8))
save('boost_burst',fade(pk(L('nitro',0,1.5))*np.linspace(1,.0,int(1.5*SR))**1.3,.006,.3))
# --- weather and air
save('thunder_0',fade(L('Thunder-Close-Strike',.62,6.4),.002,1.8),q='80k'); save('thunder_1',fade(L('Thunder-Mid-Crack-Rumble',.85,7.6),.004,1.6),q='80k'); save('thunder_2',fade(L('Thunder-Distant-Rumble',9.0,17.6),.6,2.2),q='64k')
r=L('Mid-Rain-Steady-Close',9.5); save('rain_loop',ring(r,8.0),True,'80k',.6); save('gust',fade(L('Wind-Gust-Corridor',2.0,8.2),.8,2.0),q='64k')
save('amb_night_loop',ring(hp(L('Bed-Crickets-Night',14),900),9.0),True,'64k',.6); save('amb_birds_loop',ring(hp(L('Bed-Forest-Birds-Wind'),1500),12.0,1.0),True,'64k',.6)
save('crowd_cheer',fade(L('goal',.05,6.2),.15,2.4),q='80k'); save('applause',fade(L('applause',.2,6.5),.3,2.4),q='80k'); save('car_horn',fade(L('carhorn',.05,.48),.004,.12))
save('swell',fade(L('Riser-Cymbal-Swell',2.4,5.35),.1,.05))
# --- the city's own: birds
crow=pk(L('misc_crow',0,.36))
caw=lambda r0,r1,g=1:fade(rate(crow,[r0,r1*1.0,r1*.97,r0*.9]),.012,.05)*g
save('life_crow_0',mix((caw(.95,1.05),0,1),(caw(.93,1.02),.5,.9),(caw(.9,.98),1.02,.75))); save('life_crow_1',mix((caw(.84,.9),0,1),(caw(.86,.92),.62,.8)))
gull=lambda r0,r1:hp(caw(r0,r1),1100)
save('life_gull_0',mix((fade(rate(np.concatenate([crow,crow[::-1][:4000]]),[1.35,1.95,1.75,1.45]),.02,.05),0,1),*[(gull(1.7,2.15-.05*k),.36+.2*k,.95-.13*k) for k in range(5)]))
save('life_gull_1',mix((gull(1.4,1.85),0,1),(gull(1.5,1.7),.3,.7))); save('life_gull_2',mix(*[(gull(1.9,2.3),.15*k,.6+.1*(k%3)) for k in range(7)]))
bA,bB=L('birdsA'),L('birdsB'); save('life_chirp_0',fade(hp(bA[int(2.85*SR):int(4.75*SR)],1500),.02,.15)); save('life_chirp_1',fade(hp(rate(bA[int(2.85*SR):int(4.0*SR)],1.22),1500),.02,.1))
save('life_parrot_0',fade(bB[int(5.1*SR):int(5.75*SR)],.02,.1)); save('life_parrot_1',mix((fade(bB[int(9.75*SR):int(10.35*SR)],.02,.08),0,1),(fade(bB[int(11.0*SR):int(11.5*SR)],.02,.1),.55,.9)))
save('life_falcon_0',fade(hp(rate(bA[int(3.0*SR):int(3.45*SR)],[.62,.5,.42]),900),.02,.2))
wh=pk(hp(L('Whoosh-Stick',.07,.24),250)); sw=pk(hp(L('perc_swash',.02,.16),600)); ps=[]; t=0
for k in range(11): ps+= [(fade(rate(wh,1.25),.004,.03),t,.9*(1-k/14)),(fade(sw,.003,.03),t+.02,.42*(1-k/14))]; t+=.062+.007*k
save('life_flutter',mix(*ps))
# whale: a bowed glass, four octaves down, sliding as they sing
gl=L('ambi_glass_rub'); save('life_whale',fade(lp(mix((rate(gl[:int(1.0*SR)],[.16,.25,.2,.31,.18]),0,1),(rate(gl[int(.6*SR):int(1.3*SR)],[.33,.24,.36]),1.1,.5)),1500)[:int(4.2*SR)],.3,1.0))
# ship: a locomotive's horn at half speed
h=L('Train-Horn-Locomotive',11.72,12.32); hh=rate(h,.5); n=int(.35*SR); a=hh[:-1]; k=np.linspace(0,1,n); y=np.concatenate([a[:-n],a[-n:]*(1-k)+a[int(.25*SR):int(.25*SR)+n]*k,a[int(.25*SR)+n:]]); save('life_horn',fade(lp(y,1500),.12,.6))
# jets: a burst of burning gas, its pitch falling as they pass
nz=L('nitro',.3,6.8); N=int(3.6*SR); y=rate(nz,[1.5,1.45,1.15,.8,.7])[:N]; u=np.linspace(0,1,len(y)); y=lp(y,900)*.8+hp(lp(y,5200),700)*np.exp(-((u-.45)*5)**2); save('life_jet',fade(y*np.exp(-((u-.46)*3.0)**2),.2,.6))
save('life_burner',fade(lp(L('nitro',1,2.9),1900),.12,.5))
bw=L('Bell-Tibetan-Bowl',.02,7); save('life_bell',fade(mix((rate(bw,1.02),0,1),(rate(L('Metal-Hit'),.5),0,.5),(rate(bw,.51)[:int(4.5*SR)],0,.4))[:int(4.6*SR)],.001,2.2))
# helicopter: thirteen blade slaps a second, each a stick through air over a thud, on burning-gas noise
th=lp(pk(L('Thud-Heavy-Dirt',.40,.54)),420); B=2*SR; y=np.zeros(B)
for k in range(26):
    for x,g in ((fade(rate(wh,1.0),.004,.05),.8),(fade(th,.002,.05),1.0)):
        i=int(k/13*SR); g*=.94+.06*(k%2); ix=(i+np.arange(len(x)))%B; np.add.at(y,ix,x*g)
bed=ring(lp(L('nitro',.5),1400),2.0,.5); tone=ring(hp(L('nitro',.5),3500),2.0,.5); save('life_heli_loop',y/abs(y).max()+pk(bed)*.22+pk(tone)*.05,True)
for a in d: print('%-16s %.2fs %6d'%a)
print('total',sum(a[2] for a in d))
