#!/usr/bin/env python3
"""Build ONE cohesive, seamless-loop site soundtrack from Bala's own clips + a self-synthesised pad.
No outside music. Usage: python3 make-soundtrack.py  (needs ffmpeg + numpy)
Output: ../site/assets/scroll/audio/soundtrack.m4a  (+ report.json)"""
import numpy as np, subprocess, os, json, wave, re
UP='/workspace/scroll-hero/uploads'; W='/workspace/scroll-hero/audio-build/work'; os.makedirs(W,exist_ok=True)
OUT='/workspace/scroll-hero/site/assets/scroll/audio'; os.makedirs(OUT,exist_ok=True)
SR=44100
# kept clips, in mood order (airy -> warm -> bright -> calm -> resolve). (name, start, end) trims in seconds
KEEP=[('intro',0.0,8.0),('new-0505',0.0,11.58),('hotels',3.4,9.8),('car-rentals',0.0,12.0),('import-export',1.2,13.0),('visa',0.0,10.5),('brand-v2',0.0,15.0)]
XF=2.0   # crossfade seconds
TARGET=-16.0

def sh(c): subprocess.run(c,shell=True,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
def rd(p):
    w=wave.open(p); x=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).reshape(-1,2).astype(np.float64)/32768; return x
def wr(p,x):
    x=np.clip(x,-1,1); w=wave.open(p,'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype(np.int16).tobytes()); w.close()
def lufs(p):
    o=subprocess.run(f'ffmpeg -hide_banner -nostats -i {p} -af ebur128 -f null - 2>&1',shell=True,capture_output=True,text=True).stdout
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS',o)[-1])

# 1. clean each kept clip: de-click, de-clip, high-pass 70 Hz, gentle mud cut + air lowpass, -> -16 LUFS
clips=[]; rep={}
for n,a,b in KEEP:
    raw=f'{W}/{n}.raw.wav'; cl=f'{W}/{n}.clean.wav'
    sh(f'ffmpeg -y -ss {a} -to {b} -i {UP}/{n}.mp4 -vn -ac 2 -ar {SR} -af "adeclip,adeclick,highpass=f=70:poles=2,equalizer=f=250:t=q:w=1:g=-2,equalizer=f=3500:t=q:w=1:g=-1.5,lowpass=f=12000" {cl}')
    g=TARGET-lufs(cl); x=rd(cl)*10**(g/20)
    x=np.tanh(x*0.9)/0.9*0.98 if np.abs(x).max()>0.9 else x    # soft safety ceiling
    # per-clip edge fades (15 ms) so no clicks even before crossfade
    f=int(.015*SR); x[:f]*=np.linspace(0,1,f)[:,None]; x[-f:]*=np.linspace(1,0,f)[:,None]
    clips.append(x); rep[n]={'gain_db':round(g,1),'seconds':round(len(x)/SR,1)}

# 2. equal-power crossfade chain
def xfade(a,b,n):
    t=np.linspace(0,1,n)[:,None]; fa=np.cos(t*np.pi/2); fb=np.sin(t*np.pi/2)
    return np.concatenate([a[:-n], a[-n:]*fa+b[:n]*fb, b[n:]])
n=int(XF*SR); track=clips[0]
for c in clips[1:]: track=xfade(track,c,n)
# 3. seamless loop: fold the tail into the head with the same equal-power crossfade
L=len(track); head=track[:n]; tail=track[-n:]
t=np.linspace(0,1,n)[:,None]
loop=np.concatenate([tail*np.cos(t*np.pi/2)+head*np.sin(t*np.pi/2), track[n:-n]])
LOOP=len(loop)
# 4. our own ambient pad (licence-free, synthesised): soft D drone + fifth + octave, slow breathing; every LFO period divides the loop length exactly
T=LOOP/SR; tt=np.arange(LOOP)/SR
def cyc(k): return k/T      # whole cycles per loop
pad=np.zeros(LOOP)
for f0,amp,k in [(73.42,1.0,5),(110.0,.6,7),(146.83,.5,6),(220.0,.25,9),(293.66,.15,8)]:
    f=round(f0*T)/T                       # snap to whole cycles so the loop wraps with no click
    for det in (-0.6,0.0,0.6):            # tiny detune = slow chorus shimmer
        ff=round((f+det)*T)/T
        env=0.75+0.25*np.sin(2*np.pi*cyc(k)*tt+k)
        pad+=amp*np.sin(2*np.pi*ff*tt+det)*env
pad=np.stack([pad,np.roll(pad,int(.011*SR))],1)      # tiny Haas offset for width
pad/=np.abs(pad).max()
wr(f'{W}/pad.wav',pad*0.5); padg=-30.0-lufs(f'{W}/pad.wav')
pad=pad*0.5*10**(padg/20)                              # pad sits ~14 dB under the music (~-30 LUFS)
mix=loop+pad
wr(f'{W}/mix.wav',mix)
# 5. final polish: gentle glue compression, true-peak limiter, loudness to -16 LUFS, encode AAC
sh(f'ffmpeg -y -i {W}/mix.wav -af "acompressor=threshold=0.18:ratio=2:attack=30:release=300:makeup=1,loudnorm=I={TARGET}:TP=-1.5:LRA=7:linear=true,alimiter=limit=0.89" -ar 44100 {W}/final.wav')
sh(f'ffmpeg -y -i {W}/final.wav -c:a aac -b:a 96k -movflags +faststart {OUT}/soundtrack.m4a')
rep['_loop']={'seconds':round(LOOP/SR,2),'final_lufs':round(lufs(f'{W}/final.wav'),1),'bytes':os.path.getsize(f'{OUT}/soundtrack.m4a')}
json.dump(rep,open('report.json','w'),indent=1); print(json.dumps(rep,indent=1))
