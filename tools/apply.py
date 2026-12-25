import re, math, pathlib, urllib.parse
R=pathlib.Path('.')
def rd(p): return (R/p).read_text()
def wr(p,s): (R/p).parent.mkdir(parents=True,exist_ok=True); (R/p).write_text(s)
def sub(s,old,new,count=1):
    assert s.count(old)>=1, 'missing: '+old
    return s.replace(old,new,count)

WHITE={'ffe9a8':'ffffff','fff3c4':'ffffff','e3b04b':'ffffff','f6c453':'ffffff','f2c14e':'ffffff','e0ad45':'ffffff','a87a1e':'b9c9c1',
 'f4e6c8':'f7fbf9','f8ecd0':'f7fbf9','fff6e3':'ffffff','fff8ea':'ffffff','f2e1b8':'f7fbf9','c9b98f':'c5d3cc',
 '3a3020':'214b37','3d3a1f':'214b37','1d2416':'12291f','3a1a08':'0f271e'}
ARCANE={'1b1533':'0f271e','2a2150':'173a2c','120d2b':'07140f','3a2e6b':'21483a','4a3d82':'2f624a','6a579f':'4a8264',
 '5a4b9a':'3f7a5e','8c7ab8':'79a88c','b9aedc':'a9cbb5','d2c5e8':'d3e6d5','9c92c4':'8fb3a0','382d60':'21483a',
 '2a1e3f':'12291f','3b2b50':'214b37','3b2b3a':'214b37','171128':'0b1f17','080514':'030a07','3a1730':'3a1c1c'}
def recolor(s,m):
    s=re.sub(r'(#|%23)([0-9a-fA-F]{6})([0-9a-fA-F]{2})?(?![0-9a-fA-F])',
        lambda g:g[1]+m.get(g[2].lower(),g[2])+(g[3] or ''),s)
    def rgb(g):
        h='%02x%02x%02x'%(int(g[2]),int(g[3]),int(g[4]))
        if h not in m: return g[0]
        n=m[h]; return g[1]+','.join(str(int(n[i:i+2],16)) for i in (0,2,4))+g[5]
    return re.sub(r'(rgba?\()\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)([^)]*\))',rgb,s)

# 1. yellow -> white
css=recolor(rd('public/christmas-theme.css'),WHITE)

H=rd('app-ui/interface.html')
H=sub(H,'.theme-book.christmas i{background:#f2c14e}','.theme-book.christmas i{background:#fff}')

# 2. Christmas gets its own recoloured copy of the Arcane stylesheet
dark=re.search(r'<style[^>]*id="theme-dark"[^>]*>(.*?)</style>',H,re.S)[1]
base=recolor(dark,{**ARCANE,**WHITE})
# keep the Arcane swatch in Settings looking Arcane
for rule in re.findall(r'[^{}]*\.theme-book\.dark[^{}]*\{[^{}]*\}',dark):
    base=base.replace(recolor(rule,{**ARCANE,**WHITE}),rule)

# 3. Christmas intro: header logo, hat lands before the writing
logo=next(urllib.parse.unquote(u) for u in re.findall(r'\.home-brand-mark\{[^{}]*?url\("data:image/svg\+xml,([^"]+)"\)',css))
css+='''
html[data-theme=christmas] .intro-flight-mark.xm{overflow:visible}
.xm .xm-m{fill:none;stroke:#fff;stroke-width:52;stroke-linecap:round}
.xm .xm-holly,.xm .xm-hat{opacity:0}
.xm .xm-holly{transform-origin:200px 135px}
:is(.is-playing,.is-handoff,.is-leaving) .xm .xm-holly{animation:xm-pop .36s cubic-bezier(.2,.8,.2,1) 1.08s forwards}
:is(.is-playing,.is-handoff,.is-leaving) .xm .xm-hat{animation:xm-hat .65s cubic-bezier(.3,.7,.3,1) 1.42s forwards}
html[data-theme=christmas] :is(.is-playing,.is-handoff,.is-leaving) .intro-tagline{animation-delay:2.48s}
.is-still .xm .xm-holly,.is-still .xm .xm-hat{opacity:1;transform:none}
@keyframes xm-pop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:none}}
@keyframes xm-hat{0%{opacity:0;transform:translate(-18px,-130px) rotate(-18deg)}20%{opacity:1}
65%{opacity:1;transform:translate(0,6px) rotate(3deg)}82%{transform:translate(0,-5px) rotate(-2deg)}100%{opacity:1;transform:none}}
'''
wr('public/christmas-theme.css',css)

H=sub(H,'<link rel="stylesheet" id="theme-christmas"',f'<style id="theme-christmas-base" media="not all">{base}</style>\n<link rel="stylesheet" id="theme-christmas"')

# loader: default Christmas, one-time switch for existing installs
start=H.index("<script>(function(){var t='dark'")
end=H.index('</script>',start)
L=H[start:end]
L=sub(L,"var t='dark';","var t='christmas';try{if(!localStorage.getItem('elnora.xmas.2026')){var s=JSON.parse(localStorage.getItem('elnora.settings.v1'));if(s){s.theme='christmas';localStorage.setItem('elnora.settings.v1',JSON.stringify(s))}localStorage.setItem('elnora.xmas.2026','1')}}catch(e){}")
L=sub(L,"v==='light'||v==='christmas'","v==='light'||v==='dark'")
L=sub(L,"(n===t||(t==='christmas'&&n==='dark'))?'all':'not all'});","n===t?'all':'not all'});document.getElementById('theme-christmas-base').media=t==='christmas'?'all':'not all';")
H=H[:start]+L+H[end:]

# app code
H=sub(H,'theme:`dark`,groupByFives','theme:`christmas`,groupByFives')
H,n=re.subn(r'theme:(\w+)\.theme===`light`\|\|\1\.theme===`christmas`\?\1\.theme:`dark`',r'theme:\1.theme===`light`||\1.theme===`dark`?\1.theme:`christmas`',H); assert n==1
H,n=re.subn(r'\((\w+)===(\w+)\|\|\2===`christmas`&&\1===`dark`\)\?`all`:`not all`\);',
 lambda g:f'{g[1]}==={g[2]}?`all`:`not all`);document.getElementById(`theme-christmas-base`)?.setAttribute(`media`,{g[2]}===`christmas`?`all`:`not all`);',H); assert n==1,n
XMAS='document.documentElement.dataset.theme===`christmas`'
# wordmark waits for the hat; hold longer
H,n=re.subn(r'animationDelay:`\$\{1250\+(\w+)\*45\}ms`',lambda g:'animationDelay:`${('+XMAS+'?2100:1250)+'+g[1]+'*45}ms`',H); assert n==1
H,n=re.subn(r'(\w+)\?(\w+):(nl|[\w$]+)\)\),document\.getElementById\(`elnora-boot-fallback`\)',lambda g:f'{g[1]}?{g[2]}:{XMAS}?3200:{g[3]})),document.getElementById(`elnora-boot-fallback`)',H); assert n==1,'hold'

# intro mark
import json
inner=logo[logo.index('>')+1:logo.rindex('</svg>')].strip()
i_h=inner.index('<g fill="#35a466"'); i_hat=inner.index('<g transform="rotate(-24')
cane=inner[:i_h].replace(' d=""','').strip(); holly=inner[i_h:i_hat].strip(); hat=inner[i_hat:].strip()
mask=('<defs><mask id="xm-reveal" maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="256">'
 +''.join(f'<path class="xm-m intro-line intro-{k}" pathLength="1" d="{d}"/>' for k,d in
 [('arm','M108 56H184'),('arm','M108 128H132'),('arm','M108 200H184'),('curve','M108 56a36 36 0 0 0 0 72'),('curve','M108 128a36 36 0 0 0 0 72')])
 +'</mask></defs>')
# the mask strokes must stay white and wide
css2=rd('public/christmas-theme.css')+'html[data-theme=christmas] .xm .intro-line.xm-m{stroke:#fff;stroke-width:52}\nhtml[data-theme=christmas] .intro-dots{fill:#fff}\n'
wr('public/christmas-theme.css',css2)
markup=(mask+'<g class="intro-dots">'+''.join(f'<circle cx="108" cy="{y}" r="16"/>' for y in (56,128,200))+'</g>'
 +f'<g mask="url(#xm-reveal)">{cane}</g><g class="xm-holly">{holly}</g><g class="xm-hat">{hat}</g>')
m=list(re.finditer(r'\(0,(\w+)\.jsxs\)\(`svg`,\{ref:(\w+),className:`intro-flight-mark`|(\w+)\.jsxs\)?\(`svg`,\{ref:(\w+),className:`intro-flight-mark`',H)); assert m
m=m[0]; j=m.start()
pre=m[0]; J=m[1] or m[3]; ref=m[2] or m[4]
new=(f'{XMAS}?{J}.jsx(`svg`,{{ref:{ref},className:`intro-flight-mark xm`,viewBox:`0 0 256 256`,"aria-hidden":`true`,dangerouslySetInnerHTML:{{__html:{json.dumps(markup)}}}}}):')
H=H[:j]+new+H[j:]
wr('app-ui/interface.html',H)

# 4. native: default theme and a launcher icon per theme
J='android/app/src/main/java/com/elnora/answerbook/MainActivity.java'
s=rd(J)
s=sub(s,'getString(THEME_KEY, "dark")','getString(THEME_KEY, "christmas")')
s=sub(s,'return "light".equals(theme) || "christmas".equals(theme) ? theme : "dark";','return "light".equals(theme) || "dark".equals(theme) ? theme : "christmas";')
s=sub(s,'private boolean christmasTheme = false;','private boolean christmasTheme = true;')
s=sub(s,'''    /** Applies the saved''','''    /**\n     * Points the launcher at the icon for the current theme. Done when the app leaves the\n     * screen, because some launchers close an app whose icon changes while it is open.\n     */\n    private void syncLauncherIcon() {\n        String theme = readAppTheme(this);\n        String wanted = "light".equals(theme) ? "IconLight" : "dark".equals(theme) ? "IconDark" : "IconChristmas";\n        // Enable the new entry first, so there is never a moment without a launcher icon.\n        setIcon(wanted, true);\n        for (String name : new String[] {"IconChristmas", "IconDark", "IconLight"}) {\n            if (!name.equals(wanted)) setIcon(name, false);\n        }\n    }\n\n    private void setIcon(String name, boolean on) {\n        ComponentName component = new ComponentName(getPackageName(), "com.elnora.answerbook." + name);\n        int state = on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED\n            : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;\n        if (getPackageManager().getComponentEnabledSetting(component) != state) {\n            getPackageManager().setComponentEnabledSetting(component, state, PackageManager.DONT_KILL_APP);\n        }\n    }\n\n    @Override\n    public void onStop() {\n        super.onStop();\n        if (!isChangingConfigurations()) syncLauncherIcon();\n    }\n\n    /** Applies the saved''')
s=sub(s,'import android.app.UiModeManager;\n','import android.app.UiModeManager;\nimport android.content.ComponentName;\nimport android.content.pm.PackageManager;\n')
wr(J,s)

M='android/app/src/main/AndroidManifest.xml'
s=rd(M)
f=re.search(r'\s*<intent-filter>.*?</intent-filter>\s*',s,re.S)
s=s[:f.start()]+'\n\n'+s[f.end():].lstrip(' ')
alias=''.join(f'''\n        <activity-alias\n            android:name=".{n}"\n            android:targetActivity=".MainActivity"\n            android:label="@string/title_activity_main"\n            android:icon="@mipmap/{ic}"\n            android:roundIcon="@mipmap/{ic}"\n            android:enabled="{e}"\n            android:exported="true">\n            <intent-filter>\n                <action android:name="android.intent.action.MAIN" />\n                <category android:name="android.intent.category.LAUNCHER" />\n            </intent-filter>\n        </activity-alias>\n''' for n,ic,e in [('IconChristmas','ic_launcher_christmas','true'),('IconDark','ic_launcher','false'),('IconLight','ic_launcher_light','false')])
s=sub(s,'        <provider',alias.lstrip('\n')+'\n        <provider')
s=sub(s,'android:icon="@mipmap/ic_launcher"\n        android:label','android:icon="@mipmap/ic_launcher_christmas"\n        android:label')
s=sub(s,'android:roundIcon="@mipmap/ic_launcher_round"','android:roundIcon="@mipmap/ic_launcher_christmas"')
wr(M,s)

res='android/app/src/main/res/'
def icon(n,bg,fg):
    wr(res+f'mipmap-anydpi-v26/{n}.xml',f'''<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/{bg}" />\n    <foreground android:drawable="@drawable/{fg}" />\n    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />\n</adaptive-icon>\n''')
icon('ic_launcher_christmas','elnora_bg_christmas','ic_launcher_christmas_foreground')
icon('ic_launcher_light','elnora_bg_light','ic_launcher_light_foreground')
fg=rd(res+'drawable/ic_launcher_foreground.xml')
wr(res+'drawable/ic_launcher_light_foreground.xml',fg.replace('@color/intro_mark','#10291C').replace('@color/intro_accent','#1F6B45'))
# the dark icon must stay Arcane whatever night mode says
wr(res+'drawable/ic_launcher_foreground.xml',fg.replace('@color/intro_mark','#F4E6C8').replace('@color/intro_accent','#E3B04B'))

# Christmas icon: vector drawables have no dashes, so draw each candy stripe
def circ(x,y,r): return f'M{x-r} {y}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0Z'
def stripes():
    out=''
    def line(y,x2):
        nonlocal out
        x=108
        while x<x2: out+=f'M{x} {y}L{min(x+17,x2)} {y}'; x+=38
    def arc(cy):
        nonlocal out
        total=36*math.pi; t=0
        pt=lambda d:(108-36*math.sin(d/36), cy-36*math.cos(d/36))
        while t<total:
            a,b=pt(t),pt(min(t+17,total))
            out+=f'M{a[0]:.1f} {a[1]:.1f}A36 36 0 0 0 {b[0]:.1f} {b[1]:.1f}'; t+=38
    line(56,184);line(128,132);line(200,184);arc(92);arc(164)
    return out
E_D='M108 56H184M108 128H132M108 200H184M108 56a36 36 0 0 0 0 72M108 128a36 36 0 0 0 0 72'
def P(d,fill=None,stroke=None,w=0,cap='round'):
    a=f'android:pathData="{d}"'
    if fill:a+=f' android:fillColor="{fill}"'
    if stroke:a+=f' android:strokeColor="{stroke}" android:strokeWidth="{w}" android:strokeLineCap="{cap}" android:strokeLineJoin="round"'
    return f'<path {a}/>'
body=[P(E_D,stroke='#7D1620',w=48),P(E_D,stroke='#FFFFFF',w=34),P(stripes(),stroke='#D7263D',w=34,cap='butt')]
for d in re.findall(r'<path d="([^"]+)"',holly): body.append(P(d,'#35A466','#0B3B25',5))
for x,y in [(174,120),(197,137),(171,145)]: body.append(P(circ(x,y,15),'#E8303F','#7D1620',5))
body.append('<group android:rotation="-24" android:pivotX="82" android:pivotY="52">'
 +P('M38 66Q44 6 92 4Q124 4 134 46Q112 30 106 40L122 66Z','#D7263D','#7D1620',6)
 +P('M41.5 56H122.5A13.5 13.5 0 0 1 122.5 83H41.5A13.5 13.5 0 0 1 41.5 56Z','#FFFFFF','#C5D3CC',3)
 +P(circ(137,50,15),'#FFFFFF','#C5D3CC',3)+'</group>')
wr(res+'drawable/ic_launcher_christmas_foreground.xml','''<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="108dp" android:height="108dp"\n    android:viewportWidth="108" android:viewportHeight="108">\n    <group android:scaleX="0.26" android:scaleY="0.26" android:translateX="19.5" android:translateY="21.5">\n        '''+'\n        '.join(body)+'''\n    </group>\n</vector>\n''')
# launch screen defaults to Christmas
for p in ['values/colors_app.xml','values-night/colors_app.xml','values-night-v31/colors_app.xml']:
    f_=res+p
    if (R/f_).exists():
        s=rd(f_); s=re.sub(r'(name="launch_bg">)#1B1533',r'\g<1>#0F271E',s); s=re.sub(r'(name="launch_mark">)#F4E6C8',r'\g<1>#FFFFFF',s); wr(f_,s)
s=rd(res+'drawable/splash_icon_dark.xml').replace('@color/elnora_mark_dark','#FFFFFF')
wr(res+'drawable/splash_icon_christmas.xml',s)
S=res+'values/styles.xml'; s=rd(S)
k=s.index('Launch.Christmas'); s=s[:k]+s[k:].replace('@drawable/splash_icon_dark','@drawable/splash_icon_christmas',1); wr(S,s)

# 5. festive touches inside the creation menu and tomes
s=rd('public/christmas-theme.css')+'''
html[data-theme=christmas] .forge-screen .forge-btn{background:linear-gradient(#e23449,#bd1f34);color:#fff;border:1.5px solid #fff;box-shadow:0 4px 0 #7d1620}
html[data-theme=christmas] .forge-head{background-image:repeating-linear-gradient(-45deg,#d7263d 0 8px,#fff 8px 16px);background-repeat:no-repeat;background-size:calc(100% - 32px) 6px;background-position:50% 100%}
html[data-theme=christmas] .forge-screen .forge-icon.on,html[data-theme=christmas] .forge-screen .forge-option-choice.on{background:#c8243a;color:#fff;border-color:#fff}
'''
wr('public/christmas-theme.css',s)
s=rd('public/christmas-theme.css')+'''
html[data-theme=christmas] .qcard.qcard{border-top:4px solid #fff}
html[data-theme=christmas] .qcard .qnum{background:#c8243a;color:#fff;border-color:#fff}
html[data-theme=christmas] .bubble.bubble.on{background:#c8243a;color:#fff;border-color:#fff}
'''
wr('public/christmas-theme.css',s)

# 6. the release's emulator check looked for gold; Christmas now has red instead
T='e2e/android_theme_smoke.py'
s=rd(T)
s=sub(s,'if r > 150 and g > 90 and b < 140 and r > g * 1.1)','if r > 150 and r > g * 1.6 and r > b * 1.4)')
s=s.replace('gold_content_ratio','red_content_ratio',5).replace('gold = sum','red = sum').replace('round(gold /','round(red /')
wr(T,s)
