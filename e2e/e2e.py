"""End-to-end verification against the production build, driven in headless Chromium
with a phone-sized viewport. Uses a persistent profile so "restart" is a real
browser relaunch, not just a reload."""
import json, os, shutil, sys, tempfile
from playwright.sync_api import sync_playwright, expect

URL = 'http://127.0.0.1:4173/'
SHOTS = os.environ.get('SHOTS', '/tmp/shots')
os.makedirs(SHOTS, exist_ok=True)
profile = tempfile.mkdtemp(prefix='elnora-prof-')
results = []

def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS' if cond else 'FAIL'), name, detail)

def launch(p, w=360, h=740, dark=False):
    ctx = p.chromium.launch_persistent_context(
        profile, viewport={'width': w, 'height': h}, device_scale_factor=2,
        has_touch=True, is_mobile=True, color_scheme='dark' if dark else 'light')
    page = ctx.pages[0] if ctx.pages else ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    return ctx, page, errs

def settle(pg, ms=350): pg.wait_for_timeout(ms)

def idb(pg, store):
    return pg.evaluate("""(store)=>new Promise((res,rej)=>{const r=indexedDB.open('elnora');
      r.onsuccess=()=>{const db=r.result;const q=db.transaction(store).objectStore(store).getAll();
      q.onsuccess=()=>{db.close();res(q.result)};q.onerror=()=>rej(q.error)};r.onerror=()=>rej(r.error)})""", store)

def draw(pg, pts, steps=6):
    box = pg.locator('[data-testid=drawing-canvas]').bounding_box()
    px = [(box['x'] + x * box['width'], box['y'] + y * box['height']) for x, y in pts]
    pg.mouse.move(*px[0]); pg.mouse.down()
    for a, b in zip(px, px[1:]):
        for i in range(1, steps + 1):
            pg.mouse.move(a[0] + (b[0]-a[0]) * i/steps, a[1] + (b[1]-a[1]) * i/steps)
    pg.mouse.up()

def paths(pg): return pg.locator('[data-testid=drawing-canvas] path').evaluate_all("els=>els.map(e=>e.getAttribute('d'))")

with sync_playwright() as p:
    # ---------------------------------------------------------------- create
    ctx, pg, errs = launch(p)
    pg.goto(URL); pg.wait_for_selector('.empty'); settle(pg)
    check('empty state has no FAB', pg.locator('.fab').count() == 0)
    pg.screenshot(path=f'{SHOTS}/01_empty.png')
    pg.click('text=New folder'); settle(pg)
    pg.screenshot(path=f'{SHOTS}/02_create.png')
    create_btn = pg.locator('.dialog-actions >> text=Create')
    check('create disabled with empty name', create_btn.is_disabled())
    pg.fill('input[placeholder="e.g. Math Tests"]', 'Math Tests')
    pg.fill('input.num', '0')
    check('create disabled with 0 questions + error shown', create_btn.is_disabled() and pg.locator('.hint.error').count() == 1)
    pg.fill('input.num', '65')
    pg.click('.seg.wide button:has-text("2")')
    check('hint lists A, B', 'A, B' in pg.inner_text('.field .hint'))
    create_btn.click(); pg.wait_for_selector('.row')
    check('sheet opens after create', '#/f/' in pg.url)
    check('65 rows generated', pg.locator('.row').count() == 65)
    check('2 options per row', pg.locator('[data-q="1"] .bubble').count() == 2 and pg.locator('[data-q="65"] .bubble').count() == 2)
    check('header 0 / 65', '0 / 65 answered' in pg.inner_text('.bar-sub'))

    # ------------------------------------------------------------- answers
    q1a = pg.locator('[data-q="1"] .bubble').nth(0); q1b = pg.locator('[data-q="1"] .bubble').nth(1)
    q1a.click(); check('select A', q1a.get_attribute('aria-pressed') == 'true')
    q1b.click(); check('change to B', q1b.get_attribute('aria-pressed') == 'true' and q1a.get_attribute('aria-pressed') == 'false')
    check('only one option selected', pg.locator('[data-q="1"] .bubble[aria-pressed=true]').count() == 1)
    q1b.click(); check('tap again clears', q1b.get_attribute('aria-pressed') == 'false' and '0 / 65' in pg.inner_text('.bar-sub'))
    for q in range(1, 43): pg.locator(f'[data-q="{q}"] .bubble').nth(q % 2).scroll_into_view_if_needed(); pg.locator(f'[data-q="{q}"] .bubble').nth(q % 2).click()
    check('42 answered counted', '42 / 65' in pg.inner_text('.bar-sub'))
    pg.evaluate('window.scrollTo(0,0)'); settle(pg)

    # --------------------------------------------------------------- notes
    pg.click('[aria-label="Add note to question 3"]'); settle(pg)
    pg.screenshot(path=f'{SHOTS}/04_note_editor.png')
    save = pg.locator('.screen .btn.filled')
    check('note Save disabled while empty', save.is_disabled())
    short = 'Use the area formula A = πr² and check units.'
    pg.fill('.note-area', short); save.click(); settle(pg)
    check('editor closed after save', pg.locator('.note-screen').count() == 0)
    check('note shown under question 3', short in pg.inner_text('[data-q="3"] .att'))
    check('short note has no "Show more"', pg.locator('[data-q="3"] .more').count() == 0)
    long = ' '.join(['This is a long explanation of the solution that keeps going.'] * 8)
    pg.click('[aria-label="Add note to question 5"]'); pg.fill('.note-area', long); pg.locator('.screen .btn.filled').click(); settle(pg)
    h_collapsed = pg.locator('[data-q="5"] .note-text').bounding_box()['height']
    check('long note is collapsed to ~2 lines', h_collapsed < 50, f'{h_collapsed:.0f}px')
    pg.click('[data-q="5"] .more'); settle(pg, 150)
    h_open = pg.locator('[data-q="5"] .note-text').bounding_box()['height']
    check('expanding shows the full note', h_open > h_collapsed * 2 and 'Show less' in pg.inner_text('[data-q="5"] .att'), f'{h_open:.0f}px')
    pg.click('[data-q="5"] .more'); settle(pg, 150)
    check('collapse again', pg.locator('[data-q="5"] .note-text').bounding_box()['height'] < 50)
    # edit
    pg.click('[aria-label="Edit note for question 3"]'); settle(pg)
    check('editor preloads text', pg.input_value('.note-area') == short)
    pg.fill('.note-area', short + ' EDITED'); pg.locator('.screen .btn.filled').click(); settle(pg)
    check('edit saved', 'EDITED' in pg.inner_text('[data-q="3"] .att'))
    # discard guard
    pg.click('[aria-label="Edit note for question 3"]'); pg.fill('.note-area', 'unsaved'); pg.click('[aria-label="Close note"]'); settle(pg)
    check('discard confirm appears', pg.locator('text=Discard changes?').count() == 1)
    pg.click('text=Keep editing'); settle(pg, 200)
    check('keep editing stays in editor', pg.locator('.note-screen').count() == 1 and pg.input_value('.note-area') == 'unsaved')
    pg.go_back(); settle(pg)
    check('Back shows discard confirm, not exit', pg.locator('text=Discard changes?').count() == 1 and pg.locator('.note-screen').count() == 1)
    pg.go_back(); settle(pg)
    check('Back dismisses confirm only', pg.locator('text=Discard changes?').count() == 0 and pg.locator('.note-screen').count() == 1)
    pg.click('[aria-label="Close note"]'); pg.click('.dialog-actions >> text=Discard'); settle(pg)
    check('discard closes editor, note unchanged', pg.locator('.note-screen').count() == 0 and 'unsaved' not in pg.inner_text('[data-q="3"] .att') and '#/f/' in pg.url)
    # delete
    pg.click('[aria-label="Edit note for question 3"]'); pg.click('[aria-label="Delete note"]'); pg.click('.dialog-actions >> text=Delete'); settle(pg)
    check('note deleted', pg.locator('[data-q="3"] .att').count() == 0)
    # Back button inside editor
    pg.click('[aria-label="Add note to question 3"]'); settle(pg); pg.go_back(); settle(pg)
    check('Back closes note editor and stays on sheet', pg.locator('.note-screen').count() == 0 and pg.locator('.row').count() == 65)

    # ------------------------------------------------------------- drawing
    pg.click('[aria-label="Add drawing to question 7"]'); settle(pg)
    pg.screenshot(path=f'{SHOTS}/05_draw_empty.png')
    save = pg.locator('.screen .btn.filled')
    check('drawing Save disabled when untouched', save.is_disabled())
    check('undo/redo/clear disabled initially', all(pg.locator(f'[aria-label="{l}"]').is_disabled() for l in ['Undo', 'Redo', 'Clear drawing']))
    draw(pg, [(.2, .2), (.5, .2), (.5, .5), (.2, .5), (.2, .2)])           # square, black medium
    pg.click('[aria-label="Red"]'); pg.click('[aria-label="Thick stroke"]')
    draw(pg, [(.25, .7), (.75, .85)])                                        # red thick line
    pg.click('[aria-label="Blue"]'); pg.click('[aria-label="Thin stroke"]')
    draw(pg, [(.6, .25), (.8, .45), (.6, .45), (.6, .25)])                   # blue thin
    n = len(paths(pg)); check('3 strokes drawn', n == 3, str(n))
    pg.screenshot(path=f'{SHOTS}/06_draw_strokes.png')
    pg.click('[aria-label="Undo"]'); check('undo removes last stroke', len(paths(pg)) == 2)
    pg.click('[aria-label="Redo"]'); check('redo restores it', len(paths(pg)) == 3)
    pg.click('[aria-label="Eraser"]')
    draw(pg, [(.2, .7), (.5, .78)], steps=10)                                # scrub across red line
    check('eraser removes only touched stroke', len(paths(pg)) == 2, str(len(paths(pg))))
    pg.click('[aria-label="Undo"]'); check('eraser is undoable as one step', len(paths(pg)) == 3)
    pg.click('[aria-label="Clear drawing"]'); check('clear empties page', len(paths(pg)) == 0)
    pg.click('[aria-label="Undo"]'); check('clear is undoable', len(paths(pg)) == 3)
    before = paths(pg)
    pg.click('.screen .btn.filled'); settle(pg)
    check('drawing editor closed after save', pg.locator('.draw-screen').count() == 0)
    check('thumbnail under question 7', pg.locator('[data-q="7"] .dthumb svg path').count() == 3)
    hh = pg.locator('[data-q="7"]').bounding_box()['height']
    check('row with drawing stays compact (<=122px)', hh <= 122, f'{hh:.0f}px')
    pg.screenshot(path=f'{SHOTS}/07_sheet_attachments.png')
    # independent note + drawing on same question
    pg.click('[aria-label="Add note to question 7"]'); pg.fill('.note-area', 'Square + two triangles'); pg.locator('.screen .btn.filled').click(); settle(pg)
    check('question can have both note and drawing', pg.locator('[data-q="7"] .note-text').count() == 1 and pg.locator('[data-q="7"] .dthumb').count() == 1)
    hh = pg.locator('[data-q="7"]').bounding_box()['height']; check('both together still compact (<=122px)', hh <= 122, f'{hh:.0f}px')
    pg.click('[data-q="7"] .dthumb'); settle(pg)
    after = paths(pg)
    check('tapping preview reopens identical drawing', after == before and len(after) == 3)
    pg.click('[aria-label="Close drawing"]'); settle(pg)
    check('closing untouched editor needs no confirm', pg.locator('.draw-screen').count() == 0)
    # discard guard on drawing + Back
    pg.click('[data-q="7"] .dthumb'); settle(pg); draw(pg, [(.1, .9), (.3, .95)])
    pg.go_back(); settle(pg)
    check('Back with unsaved strokes asks first', pg.locator('text=Discard changes?').count() == 1 and pg.locator('.draw-screen').count() == 1)
    pg.click('text=Keep editing'); settle(pg, 200)
    pg.click('[aria-label="Undo"]'); pg.click('[aria-label="Close drawing"]'); settle(pg)
    check('undoing back to saved state = clean close', pg.locator('.draw-screen').count() == 0)
    # drawing delete
    pg.click('[aria-label="Add drawing to question 9"]'); settle(pg); draw(pg, [(.3, .3), (.6, .6)]); pg.click('.screen .btn.filled'); settle(pg)
    check('second drawing saved', pg.locator('[data-q="9"] .dthumb').count() == 1)
    pg.click('[data-q="9"] .dthumb'); settle(pg); pg.click('[aria-label="Drawing options"]'); pg.click('text=Delete drawing'); pg.click('.dialog-actions >> text=Delete'); settle(pg)
    check('drawing deleted', pg.locator('[data-q="9"] .dthumb').count() == 0 and pg.locator('.draw-screen').count() == 0)

    # ----------------------------------------------------------- filters
    pg.click('.chip:has-text("Unanswered")'); settle(pg, 150)
    check('unanswered filter = 23 rows', pg.locator('.row').count() == 23, str(pg.locator('.row').count()))
    pg.click('.chip:has-text("With notes")'); settle(pg, 150)
    check('notes filter lists question 5 and 7', pg.locator('.row').count() == 2, str(pg.locator('.row').count()))
    pg.click('.chip:has-text("All")')
    for q in range(43, 66): pg.locator(f'[data-q="{q}"] .bubble').first.scroll_into_view_if_needed(); pg.locator(f'[data-q="{q}"] .bubble').first.click()
    pg.click('.chip:has-text("Unanswered")'); settle(pg, 150)
    check('unanswered empty state when complete', 'Everything is answered' in pg.inner_text('body'))
    pg.click('.chip:has-text("All")')
    pg.evaluate('window.scrollTo(0,0)')
    check('console clean so far', not errs, str(errs))
    ctx.close()

    # ---------------------------------------------------------- restart
    ctx, pg, errs = launch(p)
    pg.goto(URL); pg.wait_for_selector('.folder'); settle(pg)
    check('folder card shows 65 / 65 after restart', '65 / 65' in pg.inner_text('.folder-count'))
    pg.screenshot(path=f'{SHOTS}/08_home_complete.png')
    pg.click('.folder-main'); pg.wait_for_selector('.row'); settle(pg)
    check('answers survived restart', pg.locator('.row.done').count() == 65)
    check('answer values survived (Q1=B,Q2=A)', pg.locator('[data-q="1"] .bubble').nth(1).get_attribute('aria-pressed') == 'true' and pg.locator('[data-q="2"] .bubble').nth(0).get_attribute('aria-pressed') == 'true')
    check('notes survived restart', 'Square + two triangles' in pg.inner_text('[data-q="7"] .att') and pg.locator('[data-q="5"] .note-text').count() == 1)
    pg.click('[data-q="7"] .dthumb'); settle(pg)
    check('drawing survived restart pixel-identically', paths(pg) == before)
    rec = [r for r in idb(pg, 'drawings') if r['q'] == 7][0]
    check('stored as raw points (3 strokes, 3 colours)', len(rec['data']['strokes']) == 3 and len({s['c'] for s in rec['data']['strokes']}) == 3)
    pg.click('[aria-label="Close drawing"]'); settle(pg)

    # ------------------------------------------------ edit setup (shrink)
    pg.click('[aria-label="Folder options"]'); pg.click('text=Edit setup'); settle(pg)
    pg.fill('input.num', '50'); settle(pg, 250)
    check('warning lists what will be deleted', pg.locator('.warn').count() == 1 and '15 answers' in pg.inner_text('.warn'), pg.inner_text('.warn') if pg.locator('.warn').count() else '')
    check('button becomes destructive', pg.locator('.dialog-actions .btn.danger').count() == 1)
    pg.screenshot(path=f'{SHOTS}/09_edit_warning.png')
    pg.fill('input.num', '70'); settle(pg, 250)
    check('growing shows no warning', pg.locator('.warn').count() == 0)
    pg.click('.seg.wide button:has-text("5")'); pg.click('.dialog-actions >> text=Save'); settle(pg, 400)
    check('grown to 70 rows, answers kept', pg.locator('.row').count() == 70 and pg.locator('.row.done').count() == 65 and pg.locator('[data-q="1"] .bubble').count() == 5)
    check('Q1 answer B preserved after option change', pg.locator('[data-q="1"] .bubble').nth(1).get_attribute('aria-pressed') == 'true')
    pg.click('[aria-label="Folder options"]'); pg.click('text=Edit setup'); settle(pg)
    pg.fill('input.num', '60'); pg.click('.seg.wide button:has-text("3")'); settle(pg, 250)
    msg = pg.inner_text('.warn'); check('warning mentions removed questions & options', 'Questions 61' in msg or 'Questions 66' in msg, msg)
    pg.click('.dialog-actions >> text=Apply and delete'); settle(pg, 400)
    check('shrunk to 60 rows / 3 options', pg.locator('.row').count() == 60 and pg.locator('[data-q="1"] .bubble').count() == 3)
    check('notes/drawings under 60 preserved', pg.locator('[data-q="7"] .dthumb').count() == 1 and pg.locator('[data-q="5"] .note-text').count() == 1)

    # ------------------------------------------------------ rename / delete
    pg.click('[aria-label="Folder options"]'); pg.click('text=Rename'); settle(pg)
    pg.fill('input[placeholder="e.g. Math Tests"]', 'Maths 2'); pg.click('.dialog-actions >> text=Save'); settle(pg, 300)
    check('renamed', 'Maths 2' in pg.inner_text('.bar-main'))
    pg.click('[aria-label="Back to folders"]'); pg.wait_for_selector('.folder'); settle(pg)
    check('back returns to folder list', pg.url.endswith('#/') or '#/f/' not in pg.url)
    pg.click('.fab'); settle(pg); pg.fill('input[placeholder="e.g. Math Tests"]', 'Physics'); pg.fill('input.num', '30'); pg.click('.seg.wide button:has-text("4")'); pg.click('.dialog-actions >> text=Create'); pg.wait_for_selector('.row'); settle(pg)
    check('second folder isolated (30 rows, 4 opts, 0 answered)', pg.locator('.row').count() == 30 and pg.locator('.row.done').count() == 0 and pg.locator('[data-q="1"] .bubble').count() == 4)
    pg.go_back(); pg.wait_for_selector('.folder'); settle(pg)
    check('Back from sheet goes to list (2 folders)', pg.locator('.folder').count() == 2)
    pg.screenshot(path=f'{SHOTS}/10_home_two.png')
    pg.locator('.folder').nth(0).locator('[aria-label^="Options for"]').click(); pg.click('text=Delete'); settle(pg)
    check('delete asks first and states consequences', 'can’t be undone' in pg.inner_text('.dialog') and '60 questions' in pg.inner_text('.dialog'), pg.inner_text('.dialog-text'))
    pg.click('.dialog-actions >> text=Cancel'); settle(pg, 200)
    check('cancel keeps folder', pg.locator('.folder').count() == 2)
    pg.locator('.folder').nth(0).locator('[aria-label^="Options for"]').click(); pg.click('text=Delete'); pg.click('.dialog-actions >> text=Delete'); settle(pg, 400)
    check('folder deleted', pg.locator('.folder').count() == 1 and 'Physics' in pg.inner_text('.folder-name'))
    check('its data is gone from storage', len(idb(pg, 'answers')) == 0 and len(idb(pg, 'notes')) == 0 and len(idb(pg, 'drawings')) == 0)
    check('console clean after restart phase', not errs, str(errs))
    ctx.close()

    # ---------------------------------------------- layout on small phones
    for (w, h) in [(320, 640), (360, 740), (390, 844), (412, 915)]:
        ctx, pg, errs = launch(p, w, h)
        pg.goto(URL); pg.wait_for_selector('.folder'); pg.click('.fab'); settle(pg)
        pg.fill('input[placeholder="e.g. Math Tests"]', f'Five options {w}'); pg.fill('input.num', '40'); pg.click('.seg.wide button:has-text("5")'); pg.click('.dialog-actions >> text=Create'); pg.wait_for_selector('.row'); settle(pg)
        pg.click('[aria-label="Add note to question 2"]'); pg.fill('.note-area', 'x ' * 150); pg.locator('.screen .btn.filled').click(); settle(pg)
        ov = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        vis = pg.evaluate("""()=>{const top=document.querySelector('.filters').getBoundingClientRect().bottom;
            return [...document.querySelectorAll('.row')].filter(r=>{const b=r.getBoundingClientRect();return b.top>=top-1&&b.bottom<=innerHeight}).length}""")
        small = pg.evaluate("""()=>Math.min(...[...document.querySelectorAll('.bubble,.act')].map(e=>{const b=e.getBoundingClientRect();return Math.min(b.width,b.height)}))""")
        rowfit = pg.evaluate("""()=>{const r=document.querySelector('[data-q="1"] .row-main'),a=document.querySelector('[data-q="1"] .acts').getBoundingClientRect();return a.right<=innerWidth}""")
        check(f'{w}x{h}: no horizontal overflow, actions on screen', ov <= 0 and rowfit, f'overflow={ov}')
        check(f'{w}x{h}: shows >=4 rows w/ 5 options', vis >= 4, f'{vis} rows fully visible')
        check(f'{w}x{h}: smallest touch target >=30px', small >= 30, f'{small:.0f}px')
        pg.screenshot(path=f'{SHOTS}/11_sheet_{w}.png')
        ctx.close()

    # ------------------------------------------------------------- dark
    ctx, pg, errs = launch(p, 360, 740, dark=True)
    pg.goto(URL); pg.wait_for_selector('.folder'); pg.click('.folder-main'); pg.wait_for_selector('.row'); settle(pg)
    pg.locator('[data-q="1"] .bubble').nth(1).click(); pg.click('[aria-label="Add note to question 4"]'); pg.fill('.note-area', 'Dark mode note'); pg.locator('.screen .btn.filled').click(); settle(pg)
    pg.click('[aria-label="Add drawing to question 3"]'); settle(pg); draw(pg, [(.2, .3), (.6, .5), (.3, .7)]); pg.screenshot(path=f'{SHOTS}/12_dark_draw.png'); pg.click('.screen .btn.filled'); settle(pg)
    pg.screenshot(path=f'{SHOTS}/12_dark_sheet.png')
    ctx.close()

shutil.rmtree(profile, ignore_errors=True)
failed = [r for r in results if not r[1]]
print(f'\n{len(results) - len(failed)}/{len(results)} checks passed')
sys.exit(1 if failed else 0)
