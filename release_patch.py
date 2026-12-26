import json, math, re, urllib.parse
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

def arc(cy):
    return [(108+36*math.cos(t), cy+36*math.sin(t)) for t in [math.pi*(1.5-i/48) for i in range(49)]]
LINES = [[(108,56),(184,56)], [(108,128),(132,128)], [(108,200),(184,200)], arc(92), arc(164)]
def body(r):
    return unary_union([LineString(l).buffer(r, quad_segs=24) for l in LINES]).simplify(.15)
STRIPES = unary_union([Polygon([(k,0),(k+19*1.414,0),(k+19*1.414-260,260),(k-260,260)]) for k in [n*40*1.414+6 for n in range(-1,10)]])
def d(g):
    out = ''
    for p in getattr(g, 'geoms', [g]):
        if p.area < 12: continue
        for ring in [p.exterior, *p.interiors]:
            out += 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in ring.coords[:-1]) + 'Z'
    return out
EDGE, WHITE, RED = d(body(24)), d(body(17)), d(body(17).intersection(STRIPES))
FIT = 'translate(10 22) scale(.9)'
HAT = 'translate(6 -19) translate(89 68) scale(.94) translate(-89 -68) rotate(-24 82 52)'
CROWN = 'M38 66Q42 8 90 6Q128 5 146 46Q126 34 108 36L124 66Z'
HATART = (f'<g transform="{HAT}"><rect x="30" y="64" width="108" height="27" rx="13.5" fill="#4a0a12" opacity=".28"/>'
    f'<path d="{CROWN}" fill="#d7263d" stroke="#7d1620" stroke-width="6" stroke-linejoin="round"/>'
    '<rect x="28" y="56" width="108" height="27" rx="13.5" fill="#ffffff" stroke="#c5d3cc" stroke-width="3"/>'
    '<circle cx="146" cy="49" r="14" fill="#ffffff" stroke="#c5d3cc" stroke-width="3"/></g>')
CANDY = f'<g fill-rule="evenodd"><path d="{EDGE}" fill="#7d1620"/><path d="{WHITE}" fill="#fff"/><path d="{RED}" fill="#d7263d"/></g>'

def rd(p): return open(p, encoding='utf-8', newline='').read()
def wr(p, s): open(p, 'w', encoding='utf-8', newline='').write(s)
def sub(s, a, b):
    assert s.count(a) == 1, (a, s.count(a))
    return s.replace(a, b)
def edit(p, a, b): wr(p, sub(rd(p), a, b))

# Intro
h = rd('app-ui/interface.html')
a = h.index('dangerouslySetInnerHTML:{__html:"<defs><mask id=\\"xm-') + len('dangerouslySetInnerHTML:{__html:')
inner, end = json.JSONDecoder().raw_decode(h[a:])
defs = inner[:inner.index('<g mask=')]
holly = inner[inner.index('<g class="xm-holly">') + 20:inner.index('<g class="xm-hat">')].strip()[:-4].strip()
new = f'<g transform="{FIT}">{defs}<g mask="url(#xm-reveal)">{CANDY}</g><g class="xm-holly">{holly}</g><g class="xm-hat">{HATART}</g></g>'
h = h[:a] + json.dumps(new) + h[a+end:]

# Home header mark
svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><g transform="{FIT}">{CANDY}{holly}{HATART}</g></svg>'
p = 'public/christmas-theme.css'
css, n = re.subn(r'(\.home-brand-mark\{background:url\(\\?")data:image/svg\+xml,[^"\\]+', lambda m: m[1] + 'data:image/svg+xml,' + urllib.parse.quote(svg), rd(p))
assert n == 1
# The hat lands once, then stays still
a = css.index(':is(.is-playing,.is-handoff,.is-leaving) .xm .xm-hat{')
css = css[:a] + ':is(.is-playing,.is-handoff,.is-leaving) .xm .xm-hat{transform-origin:95px 49px;animation:xm-hat .55s cubic-bezier(.35,.6,.3,1) 1.42s forwards}' + css[css.index('\n', a):]
a, b = css.index('@keyframes xm-hat{'), css.index('html[data-theme=christmas] .xm .intro-line.xm-m')
css = css[:a] + '@keyframes xm-hat{0%{opacity:0;transform:translate(0,-38px) rotate(-8deg)}30%{opacity:1}75%{opacity:1;transform:translate(0,2px) rotate(1deg)}100%{opacity:1;transform:none}}\n' + css[b:]
wr(p, css)

# Update checker and version
LOGS = [('1.0.8', 26, ['Cleaner candy cane logo and a better fitting Santa hat', 'In-app updates download correctly again']),
        ('1.0.7', 25, ['Large tomes scroll without lag']),
        ('1.0.6', 25, ['Christmas update with the Yuletide theme'])]
h = sub(h, 'GrollynTroll/Elnor/', 'GrollynTroll/Elnora/')
h = sub(h, '`Version 1.0.3`', '`Version 1.0.8`')
h = sub(h, 'e.version===`1.0.3`', 'e.version===`1.0.8`')
h = sub(h, 'var Ec=[{version:`1.0.3`', 'var Ec=[' + ''.join('{version:`%s`,date:`Dec %d, 2026`,changes:[%s]},' % (v, day, ','.join(f'`{c}`' for c in cs)) for v, day, cs in LOGS) + '{version:`1.0.3`')
wr('app-ui/interface.html', h)
p = 'src/components/UpdateChecker.tsx'
edit(p, 'GrollynTroll/Elnor/', 'GrollynTroll/Elnora/')
edit(p, 'const CHANGELOG = [\n', 'const CHANGELOG = [\n' + ''.join("  { version: '%s', date: 'Dec %d, 2026', changes: [%s] },\n" % (v, day, ', '.join(f"'{c}'" for c in cs)) for v, day, cs in LOGS))
u = rd(p).replace("e.version === '1.0.3'", "e.version === '1.0.8'").replace("'Version 1.0.3'", "'Version 1.0.8'")
wr(p, u)
edit('android/app/src/main/java/com/elnora/answerbook/AppUpdater.java', 'GrollynTroll/Elnor/', 'GrollynTroll/Elnora/')
wr('README.md', rd('README.md').replace('GrollynTroll/Elnor/', 'GrollynTroll/Elnora/'))
edit('package.json', '"version": "1.0.3"', '"version": "1.0.8"')
edit('android/app/build.gradle', 'versionName "1.0"', 'versionName "1.0.8"')

# Launcher icon
p = 'android/app/src/main/res/drawable/ic_launcher_christmas_foreground.xml'
s = rd(p)
def path(data, fill, extra=''):
    return f'        <path android:pathData="{data}" android:fillColor="{fill}"{extra}/>\n'
def stroke(c, w):
    return f' android:strokeColor="{c}" android:strokeWidth="{w}" android:strokeLineJoin="round"'
EO = ' android:fillType="evenOdd"'
OPEN = '        <group android:scaleX="0.9" android:scaleY="0.9" android:translateX="10" android:translateY="22">\n'
candy = path(EDGE, '#7D1620', EO) + path(WHITE, '#FFFFFF', EO) + path(RED, '#D7263D', EO)
s = s[:s.index('        <path android:pathData="M108 56H184')] + OPEN + candy + s[s.index('        <path android:pathData="M182 130Q'):]
hat = ('        <group android:scaleX="0.94" android:scaleY="0.94" android:pivotX="89" android:pivotY="68" android:translateX="6" android:translateY="-19">\n'
    '        <group android:rotation="-24" android:pivotX="82" android:pivotY="52">\n'
    + path('M43.5 64H124.5A13.5 13.5 0 0 1 124.5 91H43.5A13.5 13.5 0 0 1 43.5 64Z', '#4A0A12', ' android:fillAlpha="0.28"')
    + path(CROWN, '#D7263D', stroke('#7D1620', 6))
    + path('M41.5 56H122.5A13.5 13.5 0 0 1 122.5 83H41.5A13.5 13.5 0 0 1 41.5 56Z', '#FFFFFF', stroke('#C5D3CC', 3))
    + path('M132 49a14 14 0 1 0 28 0a14 14 0 1 0 -28 0Z', '#FFFFFF', stroke('#C5D3CC', 3))
    + '        </group>\n        </group>\n')
a = s.index('        <group android:rotation="-24"')
b = s.index('</group>', a) + len('</group>\n')
s = s[:a] + hat + '        </group>\n' + s[b:]
wr(p, s)
