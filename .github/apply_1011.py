import re
P='app-ui/interface.html'; s=open(P).read()
def rep(a,b,n=1):
    global s
    assert s.count(a)==n,(a,s.count(a)); s=s.replace(a,b)
m=re.search(r"e\.hourglassEndsAt\?`sand empty`:`⏳ `\+Math\.round\(e\.timeLimitSeconds/60\)\+` min`\}`:``",s); assert m
old=s[s.rfind('e.timeLimitSeconds?` · ',0,m.start()):m.end()]
rep(old,("e.timeLimitSeconds?(e.hourglassEndsAt?` · ${e.hourglassEndsAt>Date.now()?`sand running`:`sand empty`}`:B.jsxs(`span`,{children:[` · `,"
 "B.jsx(`svg`,{className:`eln-hg`,viewBox:`0 0 24 24`,\"aria-hidden\":`true`,children:B.jsx(`path`,{d:`M5 22h14M5 2h14M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2`})}),"
 "` `+Math.round(e.timeLimitSeconds/60)+` min`]})):``"))
rep("B.jsx(`ol`,{className:`rcards`,","B.jsx(`ol`,{id:`tome-question-list`,className:`rcards`,")
a=s.find("document.getElementById(`tome-question-list`),a=document.querySelector(`.filters`)"); b=s.find("\"aria-label\":`Scroll through this tome`",a)
seg=s[a:b]; assert '.dataset.q' in seg
seg=seg.replace("querySelectorAll(`.row[data-q]`)","querySelectorAll(`.row[data-q],li[data-rq]`)")
seg=re.sub(r"(\w+\[\w+\])\.dataset\.q\b",r"(\1.dataset.q??\1.dataset.rq)",seg); s=s[:a]+seg+s[b:]
rep("function hc(e,t){let n={strokes","""function elnShape(k,a,b){let[x,y]=a,[u,v]=b,o=[],L=(p,q,r,t)=>{let n=Math.max(1,Math.ceil(Math.hypot(r-p,t-q)/6));for(let i=0;i<=n;i++)o.push([p+(r-p)*i/n,q+(t-q)*i/n,.5])};if(k===`line`||k===`arrow`){let l=Math.hypot(u-x,v-y),g=Math.atan2(v-y,u-x),n=Math.round(g/(Math.PI/4))*(Math.PI/4);Math.abs(g-n)<.07&&(g=n,u=x+l*Math.cos(g),v=y+l*Math.sin(g));L(x,y,u,v);if(k===`arrow`){let h=Math.min(34,l*.35);for(let d of[.5,-.5]){let p=u-h*Math.cos(g+d),q=v-h*Math.sin(g+d);L(u,v,p,q);L(p,q,u,v)}}}else if(k===`rect`){L(x,y,u,y);L(u,y,u,v);L(u,v,x,v);L(x,v,x,y)}else for(let i=0;i<=72;i++){let t=i/72*Math.PI*2;o.push([(x+u)/2+Math.abs(u-x)/2*Math.cos(t),(y+v)/2+Math.abs(v-y)/2*Math.sin(t),.5])}return o}function hc(e,t){let n={strokes""")
rep("N.current={id:e.pointerId,stroke:{c:p,w:cc[h].w,s:!t,p:[[yt(n),yt(r),t?yt(e.pressure||.5):.5]]}}",
    "let k=[`line`,`arrow`,`rect`,`oval`].includes(d)?d:null,H=d===`hl`;N.current={id:e.pointerId,kind:k,a:[yt(n),yt(r)],stroke:{c:H?p+`55`:p,w:H?cc[h].w*4:cc[h].w,s:!t&&!k&&!H,p:[[yt(n),yt(r),t&&!k&&!H?yt(e.pressure||.5):.5]]}}")
rep("if(!r||r.id!==e.pointerId)return;let i=e.pointerType===`pen`,","if(!r||r.id!==e.pointerId)return;if(r.kind){let[n,i]=ht(e);r.stroke={...r.stroke,p:elnShape(r.kind,r.a,[yt(n),yt(i)])},S(e=>e+1);return}let i=e.pointerType===`pen`,")
rep("{name:`Amber`,value:`#C47A12`}]","{name:`Amber`,value:`#C47A12`},{name:`Purple`,value:`#6B3FA0`},{name:`Pink`,value:`#D6457A`}]")
rep("{name:`Thick`,w:16}]","{name:`Thick`,w:16},{name:`Marker`,w:28}]")
rep("onClick:()=>{ot(),m(e.value),f(`pen`)}},e.value))","onClick:()=>{ot(),m(e.value),(d===`eraser`||d===`pan`||d===`text`)&&f(`pen`)}},e.value)).concat(B.jsx(`input`,{type:`color`,className:`eln-pick`,\"aria-label\":`Custom ink colour`,value:p,onChange:e=>{ot(),m(e.target.value)}},`custom`))")
rep("B.jsx(`defs`,{children:B.jsx(`pattern`,{id:`dots`","B.jsxs(`defs`,{children:[B.jsx(`pattern`,{id:`eln-grid`,width:50,height:50,patternUnits:`userSpaceOnUse`,children:B.jsx(`path`,{d:`M50 0H0V50`,fill:`none`,stroke:`#2B4FA3`,strokeOpacity:.18,strokeWidth:2})}),B.jsx(`pattern`,{id:`eln-lines`,width:50,height:50,patternUnits:`userSpaceOnUse`,children:B.jsx(`path`,{d:`M0 49H50`,stroke:`#2B4FA3`,strokeOpacity:.25,strokeWidth:2})}),B.jsx(`pattern`,{id:`dots`")
rep("opacity:`0.16`})})}),","opacity:`0.16`})})]}),")
rep("fill:`url(#dots)`}),c.strokes","fill:`url(#dots)`,className:`eln-paper`}),c.strokes")
rep("B.jsxs(`div`,{className:`tool-row ink`","""B.jsx(`div`,{className:`eln-shapes`,role:`group`,"aria-label":`Shapes and paper`,children:[[`hl`,`Highlight`],[`line`,`Line`],[`arrow`,`Arrow`],[`rect`,`Box`],[`oval`,`Oval`]].map(([e,t])=>B.jsx(`button`,{className:d===e?`on`:``,"aria-pressed":d===e,onClick:()=>{ot(),f(e)},children:t},e)).concat(B.jsx(`button`,{onClick:()=>{let e=[`dots`,`grid`,`lines`,`plain`],t=document.documentElement.dataset,n=e[(e.indexOf(t.paper||`dots`)+1)%4];t.paper=n;try{localStorage.setItem(`eln-paper`,n)}catch{}},children:`Paper`},`paper`))}),B.jsxs(`div`,{className:`tool-row ink`""")
css="""<style>
.eln-hg{width:1em;height:1em;vertical-align:-.12em;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
html[data-paper=grid] .eln-paper{fill:url(#eln-grid)}html[data-paper=lines] .eln-paper{fill:url(#eln-lines)}html[data-paper=plain] .eln-paper{fill:none}
html.has-tome-ribbon .rcards{padding-right:34px}
.draw-screen .toolbar{border-radius:22px 22px 0 0;box-shadow:0 -8px 24px #0004}
.eln-shapes{display:flex;gap:4px;margin:0 -4px;overflow-x:auto;scrollbar-width:none;flex-shrink:0;padding:2px 0}
.eln-shapes button{flex:1 0 auto;min-height:38px;padding:0 8px;border-radius:999px;border:1px solid var(--line);background:none;color:var(--text);font:700 13px Nunito,system-ui,sans-serif}
.eln-shapes button.on{background:var(--accent);border-color:var(--accent);color:var(--surface)}
.draw-screen .colors,.draw-screen .tool-row.ink{overflow-x:auto;scrollbar-width:none}
.draw-screen .swatch{flex:0 0 30px;width:30px;height:30px}.draw-screen .sizes{flex-shrink:0}
.eln-pick{flex:0 0 30px;width:30px;height:30px;padding:0;border:2px dashed var(--line);border-radius:50%;background:none}
</style><script>try{document.documentElement.dataset.paper=localStorage.getItem('eln-paper')||'dots'}catch(e){}</script>
"""
rep("</head>",css+"</head>")
note='New highlighter and shape tools, paper styles and more ink colours; scrollbar on the review page; hourglass icon'
rep("var Ec=[","var Ec=[{version:`1.0.11`,date:`Dec 26, 2026`,changes:[`"+note+"`]},")
rep(":`Version 1.0.10`",":`Version 1.0.11`")
open(P,'w').write(s)
def sub(f,a,b):
    t=open(f).read(); assert a in t,(f,a); open(f,'w').write(t.replace(a,b))
sub('package.json','"version": "1.0.10"','"version": "1.0.11"')
sub('android/app/build.gradle','versionName "1.0.10"','versionName "1.0.11"')
u='src/components/UpdateChecker.tsx'
sub(u,"'Version 1.0.10'","'Version 1.0.11'")
sub(u,"const CHANGELOG = [\n","const CHANGELOG = [\n  { version: '1.0.11', date: 'Dec 26, 2026', changes: ['"+note+"'] },\n")
