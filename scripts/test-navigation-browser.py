from playwright.sync_api import sync_playwright
import json, pathlib, os, tempfile
out=pathlib.Path(os.environ.get("SCREENSHOTS_DIR", "browser-evidence"))
out.mkdir(parents=True, exist_ok=True)
def person(id,name,year=""):
    return dict(id=id,givenNames=name,surname="Exemplo",sex="unknown",birthDate=year,birthPlace="Cidade fictícia",deathDate="",deathPlace="",notes="Registro sintético")
def family(id,parents,children):
    return dict(id=id,label="Núcleo "+id,partners=parents,children=[dict(personId=c,relationship=r) for c,r in children])
people=[person("a","Ana","1880"),person("b","Bento","1882"),person("c","Clara","1904"),person("d","Davi","1905"),person("e","Elisa","1930"),person("g","Gabriel","1890"),person("f","Felipe","1914"),person("wide","Raiz extensa","1850")]+[person("x"+str(i),"Descendente "+str(i)) for i in range(145)]
families=[family("1",["a","b"],[("c","biological"),("d","adoptive")]),family("2",["c","d"],[("e","unknown")]),family("3",["a","g"],[("f","biological")]),family("4",["wide"],[("x"+str(i),"biological") for i in range(145)])]
# valid model: synthetic unrelated family groups and repeated ancestor along two paths.
project=dict(schemaVersion=1,id="synthetic-stage5",name="Genealogia sintética",createdAt="2026-01-01T00:00:00.000Z",updatedAt="2026-01-01T00:00:00.000Z",people=people,families=families)
fixture=pathlib.Path(tempfile.mkdtemp())/"linhara-synthetic.json";fixture.write_text(json.dumps(project))
def mode(page,name): page.get_by_role("button",name=name,exact=True).click()
def search(page,name):
    page.locator("[data-kin-search]").fill(name)
    page.locator(".kin-search-item").first.click()
def check_no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.evaluate("[document.documentElement.scrollWidth,innerWidth]")
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None,args=["--no-sandbox"])
    for width,height in [(1440,900),(390,844)]:
        context=browser.new_context(viewport={"width":width,"height":height},device_scale_factor=1,has_touch=width==390,is_mobile=width==390)
        page=context.new_page()
        errors=[]; page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("dialog",lambda d:d.accept())
        page.goto(os.environ.get("LINHARA_URL", "http://127.0.0.1:5173/linhara/"))
        page.locator("#restore-file").set_input_files(str(fixture))
        page.locator("[data-view=people]").click(timeout=15000)
        page.locator("[data-open-person=e]").click()
        assert page.locator(".kin-heading h2").inner_text()=="Elisa Exemplo"
        assert page.get_by_text("Dados vitais",exact=True).is_visible()
        check_no_overflow(page)
        page.screenshot(path=str(out/f"ficha-{width}.png"),full_page=True)
        mode(page,"Família")
        assert page.get_by_text("Famílias de origem · 1").is_visible()
        assert page.get_by_text("Clara Exemplo",exact=True).is_visible()
        page.screenshot(path=str(out/f"familia-{width}.png"),full_page=True)
        mode(page,"Ascendência")
        assert page.locator(".kin-node").count()==7
        check_no_overflow(page)
        page.locator(".kin-viewport").scroll_into_view_if_needed()
        page.screenshot(path=str(out/f"ascendencia-{width}.png"),full_page=True)
        canvas=page.locator(".kin-canvas")
        before=canvas.get_attribute("style")
        page.get_by_role("button",name="Aumentar zoom").click()
        assert canvas.get_attribute("style")!=before
        page.get_by_role("button",name="Centralizar").click()
        v=page.locator(".kin-viewport"); v.scroll_into_view_if_needed(); box=v.bounding_box()
        before=canvas.get_attribute("style")
        # Mouse drag desktop; touch events on mobile via CDP.
        if width==390:
            cdp=context.new_cdp_session(page); x=box["x"]+15;y=box["y"]+25
            cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":x,"y":y}]})
            cdp.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":x+70,"y":y+50}]})
            cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
        else:
            page.mouse.move(box["x"]+15,box["y"]+25);page.mouse.down();page.mouse.move(box["x"]+100,box["y"]+85,steps=8);page.mouse.up()
        assert canvas.get_attribute("style")!=before, "pan failed"
        search(page,"Ana")
        mode(page,"Descendência")
        assert page.locator(".kin-node").count()==6
        page.locator("[data-kin-filter]").select_option("biological")
        assert page.locator(".kin-node").count()==3
        page.locator("[data-kin-filter]").select_option("all")
        page.screenshot(path=str(out/f"descendencia-{width}.png"),full_page=True)
        search(page,"Raiz extensa")
        assert page.locator(".kin-node").count()==40
        page.locator("[data-kin-more]").click();assert page.locator(".kin-node").count()==80
        page.locator("[data-kin-more]").click();assert page.locator(".kin-node").count()==120
        assert "Limite de 120 nós" in page.locator(".kin-count").inner_text()
        check_no_overflow(page)
        page.reload();page.locator("[data-view=tree]").click()
        assert page.locator(".kin-heading h2").inner_text()=="Ana Exemplo"
        page.locator("[data-view=audit]").click()
        page.locator("[data-audit-run]").click()
        page.locator(".audit-summary").wait_for(timeout=15000)
        assert page.locator(".audit-issue").count()>0
        assert page.locator("#audit-results").get_attribute("aria-busy")=="false"
        check_no_overflow(page)
        page.locator("[data-view=search]").click()
        page.locator("[data-search]").fill("ana")
        assert page.locator(".person-list .person-row").count()>=1
        page.locator(".skip-link").focus()
        assert page.locator(".skip-link").evaluate("(e)=>getComputedStyle(e).transform==='matrix(1, 0, 0, 1, 0, 0)'")
        saved=page.evaluate("""async()=>{const db=await new Promise((res,rej)=>{const r=indexedDB.open('linhara-local',1);r.onsuccess=()=>res(r.result);r.onerror=rej});return await new Promise(res=>{const r=db.transaction('projects').objectStore('projects').get('active-project');r.onsuccess=()=>res(r.result.project)})}""")
        assert saved==project, "project modified"
        assert not errors,errors
        print(f"PASS {width}px: ficha, família, árvore, zoom, pan, filtro, auditoria worker, busca indexada, teclado, 40/80/120, IndexedDB intacto, sem overflow ou erros JS")
        context.close()
    browser.close()
