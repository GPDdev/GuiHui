"""Run from the project root with Python 3.11+, Playwright, Edge and FFmpeg."""
import json
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

import server
from playwright.sync_api import sync_playwright


def water_tile():
    """One synthetic water polygon, so city tests do not need the network."""
    def field(tag, value):
        return bytes([tag * 8 + 2, len(value)]) + value

    geometry = bytes([9, 0, 0, 26, 128, 32, 0, 0, 128, 32, 255, 31, 0, 15])
    feature = b'\x18\x03' + field(4, geometry)
    return field(3, field(1, b'water') + field(2, feature) + b'\x78\x02')


class StudioTest(unittest.TestCase):
    def setUp(self):
        self.dir = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(server, "OUTPUT", self.dir / "成片"))
        app = self.enterContext(server.Server(0))
        threading.Thread(target=app.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(app.shutdown)
        runner = self.enterContext(sync_playwright())
        browser = runner.chromium.launch(channel="msedge")
        self.addCleanup(browser.close)
        p = self.page = browser.new_context(viewport={"width": 1440, "height": 875}).new_page()
        self.errors = []
        p.on("pageerror", lambda e: self.errors.append(str(e)))
        p.on("console", lambda m: self.errors.append(m.text) if m.type == "error" else None)
        p.set_default_timeout(6000)
        p.goto("http://127.0.0.1:%d" % app.server_port)
        p.locator("#welcome").wait_for()

    def demo(self):
        self.page.locator("#welcome [data-act=start-demo]").click()
        self.page.locator("#welcome").wait_for(state="hidden")
        self.page.get_by_text("已存至本机").wait_for()

    def resume(self):
        self.page.locator("#resumeProject").click()
        self.page.locator("#welcome").wait_for(state="hidden")

    def click(self, name):
        self.page.locator('[data-act="%s"]:visible' % name).first.click()

    def field(self, name, value, scope="#inspector"):
        x = self.page.locator(scope+' [data-key="%s"]' % name)
        x.fill(str(value))
        x.press("Tab")

    def upload(self, name, file):
        with self.page.expect_file_chooser() as fc:
            self.click(name)
        fc.value.set_files(file)

    def project(self, action="save"):
        with self.page.expect_download() as task:
            self.click(action)
        path = self.dir / "本地工程.rail.json"
        task.value.save_as(path)
        return json.loads(path.read_text("utf-8"))

    def blank(self):
        self.click("project")
        self.click("new")
        self.field("title", "海城地铁", "dialog")
        self.click("create")

    def test_welcome_city(self):
        p = self.page
        self.assertFalse(p.locator("#resumeProject").is_visible())
        with patch("map_tiles.tile", return_value=water_tile()) as loader:
            p.fill("#startCity", "徐州")
            p.press("#startCity", "Enter")
            p.locator("#cross").wait_for()
            self.assertTrue(loader.called)
            p.locator("#importMetro").uncheck()
            self.click("city-new")
            p.locator("#welcome").wait_for(state="hidden")
            p.locator("#cityTitle").wait_for()
            self.assertIn("徐州", p.locator("#cityTitle").inner_text())
            self.assertTrue(p.locator("#osmCredit").is_visible())
            p.locator("#map").click(position={"x": 260, "y": 300})
            self.assertEqual(p.locator("#overview b").nth(1).inner_text(), "1")
            self.click("undo")
            self.assertEqual(p.locator("#overview b").nth(1).inner_text(), "0")
        self.assertEqual(self.errors, [])

    def test_change_form_and_undo(self):
        p = self.page
        self.demo()
        self.click("toggle-smooth")
        self.assertTrue(p.evaluate("project.smoothRoute"))
        self.click("new-change")
        self.field("date", "2011-10-02", "#changeForm")
        self.field("name", "新西津", "#changeForm")
        self.field("en", "New Xijin", "#changeForm")
        self.click("apply-change")
        p.locator(".historic.on").wait_for()
        self.assertEqual(p.evaluate("HistoryUI.lines()[0].nodes[0].name"), "新西津")
        p.locator("#phaseView [data-view=before]").click()
        self.assertEqual(p.evaluate("HistoryUI.lines()[0].nodes[0].name"), "西津")
        self.click("edit-change")
        self.field("name", "西津码头", "#changeForm")
        self.click("apply-change")
        self.assertEqual(p.evaluate("HistoryUI.lines()[0].nodes[0].name"), "西津码头")
        self.click("undo")
        p.wait_for_function("activeEvent().name==='新西津'")
        self.click("redo")
        p.wait_for_function("activeEvent().name==='西津码头'")
        self.click("new-change")
        p.select_option("#changeForm [data-key=kind]", "relocate")
        self.field("date", "2012-05-06", "#changeForm")
        p.locator("#changeMap").click(position={"x": 200, "y": 145})
        self.click("apply-change")
        p.locator("#changeMap").wait_for(state="hidden")
        self.assertTrue(p.evaluate("book.steps[2].after[0].nodes[0].x!==book.steps[1].after[0].nodes[0].x"))
        before = self.project()
        self.click("project")
        self.upload("load", self.dir / "本地工程.rail.json")
        p.locator("dialog").wait_for(state="hidden")
        self.assertEqual(before, self.project())
        self.assertEqual(self.errors, [])

    def test_history_snapshots_and_movie(self):
        p = self.page
        self.demo()
        self.click("project")
        self.click("show-history-demo")
        self.click("history-demo")
        p.locator(".changeDate").wait_for()
        self.assertEqual(p.locator(".historic").count(), 8)
        results = p.evaluate("""()=>{
            const scenes=book.scenes.filter(s=>s.type==='change');
            const ctx=document.createElement('canvas').getContext('2d');
            ctx.canvas.width=1280;ctx.canvas.height=720;
            const drawn=drawNetwork,summary={};
            let current;
            drawNetwork=(c,p,entries,...args)=>{
                current=entries.map(q=>q.g);
                drawn(c,p,entries,...args);
            };
            try{
                for(const s of [...scenes].reverse()){
                    frame(ctx,book,s.start+s.seconds*.6);
                    summary[s.event.kind]={
                        ...Chronicle.stats(current),
                        stations:current.flatMap(g=>g.nodes.map(n=>n.name)),
                        exact:current.length===s.after.length&&current.every((g,i)=>g===s.after[i]),
                    };
                }
                const r=book.steps.find(s=>s.event.kind==='relocate');
                summary.moved=r.before[0].nodes[2].x!==r.after[0].nodes[2].x;
                summary.unchanged=stations(project.events[0])[1].name;
            }finally{drawNetwork=drawn}
            return summary;
        }""")
        self.assertEqual(results.pop("unchanged"), "梧桐路")
        self.assertTrue(results.pop("moved"))
        self.assertTrue(all(row["exact"] for row in results.values()))
        self.assertIn("梧桐公园", results["rename"]["stations"])
        self.assertIn("东门", results["relocate"]["stations"])
        self.assertNotIn("东门", results["reroute"]["stations"])
        self.assertIn("文昌里", results["reroute"]["stations"])
        self.assertEqual(results["split"]["lineCount"], 3)
        self.assertEqual(results["merge"]["lineCount"], 2)
        self.assertLess(results["suspend"]["km"], results["resume"]["km"])
        self.assertEqual(results["suspend"]["lineCount"], 2)
        self.assertAlmostEqual(results["resume"]["km"], results["split"]["km"])
        self.assertNotIn("松林路", results["demolish"]["stations"])
        self.assertEqual(self.errors, [])

    def test_closure_range_and_dependencies(self):
        self.demo()
        result = self.page.evaluate("""()=>{
            const p=emptyProject(),l=newLine(),r=newLine(2);
            const nodes=['A','B','C','D','E'].map((name,i)=>point('station',100+i*125,200,name));
            l.points=nodes;l.date='2010';l.km=20;
            r.points=[{...nodes[0],id:uid()},point('station',100,400,'F')];r.date='2014';
            const add=(kind,date,opts)=>p.events.push({...Chronicle.make(kind),date,target:l.id,...opts});
            p.events=[l,r];
            add('rename','2011',{link:nodes[0].link,name:'New A'});
            add('relocate','2012',{link:nodes[0].link,points:[point('bend',98,204)]});
            add('suspend','2015',{scope:'range',from:nodes[1].id,to:nodes[3].id});
            add('resume','2016',{scope:'segment'});
            add('demolish','2017',{scope:'segment'});
            add('rename','2018',{link:nodes[2].link,name:'Orphan'});
            const b=compile(p);
            const shared=b.final.flatMap(g=>g.nodes.filter(n=>n.link===nodes[0].link));
            return [b.issues.length,shared.map(n=>n.name),shared.map(n=>n.x),
                b.steps.slice(3).map(s=>Chronicle.stats(s.after).count),b.final.length];
        }""")
        self.assertEqual(result, [1, ["New A", "New A"], [98, 98], [6, 5, 6, 5, 5], 3])
        self.assertEqual(self.errors, [])

    def test_deleted_dependencies_and_future_infill(self):
        self.demo()
        result = self.page.evaluate("""()=>{
            const p=emptyProject(),l=newLine(),r=newLine(2),late=newLine();
            const [a,b,c]=['A','B','C'].map((s,k)=>point('station',100+k*120,200,s));
            Object.assign(l,{points:[a,{...point('bend',220,200),trackAnchor:true,link:b.link},c],date:'2000'});
            Object.assign(late,{points:[b],infill:true,date:'2010'});
            const change={...Chronicle.make('demolish'),target:l.id,date:'2005',scope:'line'};
            p.events=[l,change,late];
            const removed=compile(p);
            change.kind='suspend';
            const closed=compile(p);
            Object.assign(change,{kind:'split',scope:'segment',no:'S',name:'S线'});
            const split=compile(p);
            r.points=[{...a,id:uid()},{...c,id:uid()}];r.date='2015';p.introId=r.id;
            p.events=[l,r,...[a,c].map(n=>({...Chronicle.make('demolish'),scope:'station',
                link:n.link,target:l.id,date:'2008'}))];
            const lost=compile(p);
            return [removed.count,removed.issues.length,closed.count,closed.km,
                    split.final.map(v=>v.line.no),lost.issues.length,lost.scenes[0].g.line.id===l.id];
        }""")
        self.assertEqual(result, [0, 1, 0, 0, ["S", "S"], 1, True])
        self.assertEqual(self.errors, [])

    def test_catalog_to_timeline(self):
        import metro_data
        for item in metro_data.catalog():
            with self.subTest(city=item["city"]):
                data = metro_data.load(item["dir"], item["file"])
                table = metro_data.DATA / "past" / (item["city"]+".json")
                records = json.loads(table.read_text("utf-8-sig"))["events"]
                names = {}
                for row in sorted(records, key=lambda r: r["date"]):
                    if row["kind"] == "rename":
                        names[row.get("no", "")+"/"+row["name"]] = row.get("new", row["name"])
                summary = self.page.evaluate("""([city,net,current])=>{
                    const points=net.segments.flatMap(s=>s.points).concat(net.past.footprint);
                    const {center,km}=Metro.frame(points,{...city,name:city.city},40);
                    const {geo,meters}=CityMap.layout(center,km,false);
                    const p=Metro.populate({...emptyProject(),geo,meters,baseType:'blank'},net);
                    const b=compile(validateProject(JSON.parse(JSON.stringify(p))));
                    const ctx=document.createElement('canvas').getContext('2d');
                    ctx.canvas.width=1280;ctx.canvas.height=720;
                    // Exercise station-only and bare-track scenes as well as the overview.
                    const samples=[b.scenes[0], b.scenes.find(s=>s.g?.nodes.length===1),
                        b.scenes.find(s=>s.g?.nodes.length===0),b.scenes.at(-1),...b.scenes.filter(s=>s.type==='change')];
                    for(const s of samples.filter(Boolean))frame(ctx,b,s.start+s.seconds*.55);
                    const names=gs=>new Set(gs.flatMap(g=>g.nodes.map(n=>n.name)));
                    const corrected=(net.renames||[]).every(r=>names(b.final).has(r.name));
                    const changes=b.steps.filter(s=>s.event.type==='change').length;
                    const all=new Set(b.final.flatMap(g=>g.nodes.map(n=>n.link))).size;
                    const missing=[];
                    for(const s of net.segments){
                        const live=b.final.filter(g=>g.line.no===s.no).flatMap(g=>g.nodes);
                        for(const n of s.points)if(n.key!=null){
                            const [x,y]=RailGeo.toWorld(geo,n.lng,n.lat);
                            const name=current[s.no+'/'+n.name]||n.name;
                            if(!live.some(pt=>pt.name===name&&Math.hypot(pt.x-x,pt.y-y)<.001))
                                missing.push([s.no,name]);
                        }
                    }
                    const operational=new Set(b.final.flatMap(g=>g.line.suspended?[]:
                        g.nodes.filter(n=>!n.suspended).map(n=>n.link))).size;
                    return [Metro.inside(points,geo),b.valid.length,all,b.scenes[0].type,
                            b.issues.map(s=>[s.event.date,s.error]),corrected,changes,missing,b.count===operational];
                }""", [item, data, names])
                self.assertEqual(summary, [True, data["past"]["count"], data["stations"], "intro",
                                           [], True, len(data["past"]["changes"]), [], True])
        self.assertEqual(self.errors, [])

    def test_direct_export_includes_retired_railway(self):
        p = self.page
        with patch("map_tiles.tile", return_value=water_tile()):
            p.fill("#startCity", "香港")
            p.press("#startCity", "Enter")
            p.locator("#cross").wait_for()
            self.click("city-export")
            p.locator("dialog [data-act=render]:enabled").wait_for()
            self.assertEqual(p.inner_text("dialog h2"), "导出视频")
            self.click("close")
            self.assertEqual(p.evaluate("""()=>{
                const state=day=>book.steps.filter(s=>s.event.date<=day).at(-1).after;
                const branch=day=>state(day).find(g=>g.line.no==='STK');
                const stops=day=>state(day).flatMap(g=>g.nodes.map(n=>n.name));
                const last=day=>state(day).find(g=>g.nodes.some(n=>n.name==='尖東')).line.no;
                return [HistoryUI.view(),!!branch('1911'),branch('1912-04-01').nodes.at(-1).name,
                        branch('1928-04-01').line.suspended,!!branch('1928-06'),
                        stops('1910-10-01').includes('大埔'),stops('1910-10-01').includes('大埔墟'),
                        stops('1966').includes('大埔滘'),stops('1984').includes('大埔滘'),
                        last('2005'),last('2010'),last('2022')];
            }"""), ["final", False, "沙頭角", True, False, True, False, True, False, "EAL", "WRL", "TML"])
            self.click("network-report")
            p.fill("#findSection", "沙頭角")
            p.locator(".sectionRow:visible").filter(has_text="拆除").first.click()
            self.click("edit-change")
            self.assertEqual(p.locator('#changeForm [data-key=date]').input_value(), "1928-06")
            self.click("apply-change")
            self.assertEqual(p.evaluate("book.issues.length"), 0)
            self.assertEqual(self.errors, [])

    def test_delayed_station_stays_on_track(self):
        p = self.page
        with patch("map_tiles.tile", return_value=water_tile()):
            p.fill("#startCity", "澳门")
            p.press("#startCity", "Enter")
            p.locator("#cross").wait_for()
            self.click("city-new")
            p.locator("#welcome").wait_for(state="hidden")
            self.assertTrue(p.evaluate("""()=>{
                const late=project.events.find(e=>e.infill);
                const n=late.points[0],bend=linked(n).find(pt=>pt.trackAnchor);
                if(!bend)return false;
                selectEvent(late.id,n.id);
                movePoint(n,{x:n.x+8,y:n.y+4});
                modify('name','测试医院');
                const older=book.valid.find(g=>g.line.points.includes(bend));
                return n.name==='测试医院' && !bend.name && n.x===bend.x && n.y===bend.y &&
                    older.samples.some(s=>s.x===n.x && s.y===n.y);
            }"""))
            self.assertEqual(self.errors, [])

    def test_import_modify_and_reframe(self):
        p = self.page
        with patch("map_tiles.tile", return_value=water_tile()):
            self.click("network-cities")
            p.locator("#catalogGrid [data-name='徐州']").click()
            p.locator("#cross").wait_for()
            self.assertTrue(p.is_checked("#importMetro"))
            self.assertIn("70 站", p.inner_text("#lineStats"))
            self.click("city-new")
            p.locator("#welcome").wait_for(state="hidden")
            self.assertEqual(p.evaluate("[book.valid.length,book.count]"), [6, 70])
            self.click("network-report")
            self.assertEqual(p.locator(".sectionRow").count(), 7)
            p.fill("#findSection", "徐州东站")
            self.assertEqual(p.locator(".sectionRow:visible").count(), 2)
            self.click("network-select")
            self.field("date", "2019-09-29")
            p.locator("#inspector .point").filter(has_text="徐州东站").first.click()
            self.field("name", "东站枢纽")
            self.field("en", "East Hub")
            linked = p.evaluate("linked(activePoint()).map(n=>[n.name,n.en])")
            self.assertGreaterEqual(len(linked), 2)
            self.assertTrue(all(n == ["东站枢纽", "East Hub"] for n in linked))
            self.click("new-line")
            self.field("name", "架空支线")
            self.field("date", "2038-01-01")
            for x in [80, 210]:
                p.locator("#map").click(position={"x": x, "y": 180})
            self.assertEqual(p.evaluate("[book.valid.length, book.count]"), [7, 72])
            km = p.evaluate("book.km")
            before = p.evaluate("Metro.coordinates(project)")
            self.click("locate-city")
            p.locator("#cross").wait_for()
            p.select_option("#cityWidth", "12")
            p.locator("#cross").wait_for()
            self.assertTrue(p.locator("[data-act=city-current]").is_disabled())
            p.select_option("#cityWidth", "100")
            p.check("#cityDetail")
            p.locator("#cross").wait_for()
            self.click("city-current")
            p.locator("dialog").wait_for(state="hidden")
            after = p.evaluate("Metro.coordinates(project)")
            self.assertAlmostEqual(p.evaluate("book.km"), km, places=7)
            self.assertEqual(len(before), len(after))
            for a, b in zip(before, after):
                for k in ("lng", "lat"):
                    self.assertAlmostEqual(a[k], b[k], places=8)
            out = self.project()
            self.assertEqual(out["events"][0]["kind"], "trial")
            self.assertEqual(out["events"][0]["date"], "2019-09-20")
            self.assertEqual(out["events"][1]["date"], "2019-09-29")
            self.assertEqual(out["events"][0]["target"], out["events"][1]["id"])
            self.assertEqual(out["events"][-1]["name"], "架空支线")
            self.assertNotIn("imported", out["events"][-1])
            self.assertTrue(out["geo"]["detail"])
            self.assertEqual(out["geo"]["span"], 100)
            self.click("undo")
            p.wait_for_function("project.geo.span===50 && !project.geo.detail")
            self.click("redo")
            p.wait_for_function("project.geo.span===100 && project.geo.detail")
            self.click("project")
            self.upload("load", self.dir / "本地工程.rail.json")
            p.locator("dialog").wait_for(state="hidden")
            self.assertEqual(self.project(), out)
            self.assertEqual(self.errors, [])

    def test_welcome_open_and_undo(self):
        p = self.page
        source = Path(__file__).resolve().parents[1] / "示例工程.rail.json"
        data = json.loads(source.read_text("utf-8"))
        data["title"] = "自定义线路工程"
        with p.expect_file_chooser() as fc:
            p.locator("#welcome [data-act=load]").click()
        fc.value.set_files({"name": "本地文件.rail.json", "mimeType": "application/json",
                            "buffer": json.dumps(data, ensure_ascii=False).encode("utf-8")})
        p.locator("#welcome").wait_for(state="hidden")
        self.assertEqual(p.locator("#projectName").inner_text(), data["title"])
        self.assertEqual(self.project(), data)
        self.field("date", "2012-08-19")
        self.click("undo")
        self.assertEqual(self.project(), data)
        self.click("redo")
        self.assertEqual(self.project()["events"][0]["date"], "2012-08-19")
        self.assertEqual(self.errors, [])

    def test_tutorial_preserves_draft(self):
        p = self.page
        self.demo()
        self.blank()
        p.locator("#map").click(position={"x": 260, "y": 300})
        self.field("name", "正式工程站")
        draft = self.project()
        for exit_mode in ("exit", "reload"):
            with self.subTest(exit_mode=exit_mode):
                self.click("home")
                p.locator("#resumeProject").wait_for()
                p.locator("#welcome [data-act=tutorial]").click()
                p.locator("body.touring #coach").wait_for()
                count = p.locator("#overview b").nth(1)
                self.assertEqual(count.inner_text(), "0")
                spot = p.locator("#guideSpot")
                spot.wait_for()
                box = spot.bounding_box()
                p.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
                self.assertEqual(count.inner_text(), "1")
                if exit_mode == "exit":
                    p.locator("#coach [data-act=tour-exit]").click()
                else:
                    p.reload()
                p.locator("#welcome").wait_for()
                self.resume()
                self.assertEqual(self.project(), draft)
        self.assertEqual(self.errors, [])

    def test_tutorial_guided_completion(self):
        p = self.page
        p.locator("#welcome [data-act=tutorial]").click()
        p.locator("body.touring #coach").wait_for()
        finished = p.locator("#coach[data-finished]")
        for _ in range(36):
            if finished.is_visible():
                break
            p.locator("#coach [data-act=tour-next]").click()
        self.assertTrue(finished.is_visible(), p.locator("#coach").inner_text())
        self.assertEqual(p.locator("#overview b").all_text_contents()[:2], ["2", "5"])
        self.assertFalse(list(server.OUTPUT.glob("*.mp4")))
        course = self.project("tour-save")
        line, extension, transfer, plan = course["events"]
        self.assertEqual([line["no"], extension["no"], transfer["no"]], ["1", "1", "2"])
        self.assertEqual(plan["type"], "plan")
        self.assertEqual(course["introId"], line["id"])
        stops = [pt for pt in line["points"] if pt["kind"] == "station"]
        self.assertEqual(stops[-1]["link"], extension["points"][0]["link"])
        self.assertEqual(stops[1]["link"], transfer["points"][0]["link"])
        p.locator("#coach [data-act=tour-exit]").click()
        p.locator("#welcome").wait_for()
        self.assertFalse(p.locator("#resumeProject").is_visible())
        self.assertEqual(self.errors, [])

    def test_edit(self):
        p = self.page
        self.demo()
        self.blank()
        rect = p.locator("#map").bounding_box()
        x, y = rect['x']+180, rect['y']+220
        def add(dx, dy):
            p.mouse.click(x+dx, y+dy)
        add(0, 0)
        self.field("name", "山口")
        self.field("en", "Mountain Pass")
        add(350, 0)
        self.field("name", "海城东")
        add(165, 0)
        self.field("name", "林园")
        self.click("back")
        p.locator('[data-tool="bend"]').click()
        add(400, 140)
        p.locator('[data-tool="depot"]').click()
        add(410, 230)
        self.field("name", "西苑车辆段")
        self.click("back")
        p.locator('[data-tool="select"]').click()
        p.mouse.move(x, y)
        p.mouse.down()
        p.mouse.move(x-50, y+22, steps=8)
        p.mouse.up()
        self.click("new-line")
        add(-50, 22)
        add(-50, 152)
        self.field("name", "南港")
        self.click("back")
        self.click("extend")
        add(175, 180)
        self.click("new-plan")
        self.field("name", "海城轨道二期规划")
        data = self.project()
        self.assertEqual(data["title"], "海城地铁")
        l1, l2, extension, plan = data["events"]
        self.assertEqual([n["name"] for n in l1["points"][:3]], ["山口", "林园", "海城东"])
        self.assertEqual(l1["points"][0]["en"], "Mountain Pass")
        self.assertEqual(l1["points"][-2]["kind"], "bend")
        self.assertEqual(l1["points"][-1]["name"], "西苑车辆段")
        self.assertEqual(l1["points"][0]["link"], l2["points"][0]["link"])
        self.assertEqual(l2["points"][1]["link"], extension["points"][0]["link"])
        self.assertEqual(plan["name"], "海城轨道二期规划")
        self.assertEqual(p.locator("#overview b").nth(1).inner_text(), "5")
        self.click("delete")
        self.click("confirm-delete")
        self.click("undo")
        self.assertEqual(p.locator(".event").count(), 4)
        self.click("redo")
        self.assertEqual(p.locator(".event").count(), 3)
        self.click("project")
        self.upload("load", self.dir / "本地工程.rail.json")
        p.locator(".event").nth(3).wait_for()
        p.wait_for_timeout(400)
        p.reload()
        self.resume()
        p.locator(".event").nth(3).wait_for()
        self.assertEqual(self.project(), data)
        self.assertEqual(self.errors, [])

    def test_intro_and_preview(self):
        p = self.page
        self.demo()
        self.click("settings")
        intro = p.locator("dialog [data-key=introId]")
        intro.select_option(index=0)
        p.locator("dialog [data-key=from]").select_option(index=2)
        p.locator("dialog [data-key=to]").select_option(index=6)
        self.field("introSec", 4, "dialog")
        self.click("apply-settings")
        data = self.project()
        line = data["events"][0]
        stations = [v for v in line["points"] if v["kind"] == "station"]
        self.assertEqual(data["introId"], line["id"])
        self.assertEqual((data["from"], data["to"]), (stations[2]["id"], stations[7]["id"]))
        self.assertEqual(data["introSec"], 4)
        self.click("preview")
        self.assertEqual(p.locator("#caption").inner_text(), "线路片头")
        opening = p.locator("#film").screenshot()
        self.click("next")
        self.assertEqual(p.locator("#caption").inner_text(), "片名")
        self.assertNotEqual(opening, p.locator("#film").screenshot())
        self.click("next")
        self.assertIn("1号线", p.locator("#caption").inner_text())
        self.click("scene-edit")
        self.assertEqual(p.locator("#inspector [data-key=no]").input_value(), "1")
        self.assertEqual(self.errors, [])

    def test_city_project(self):
        p = self.page
        self.demo()
        with patch('map_tiles.tile', return_value=water_tile()) as loader:
            p.fill('#quickCity', '徐州')
            p.press('#quickCity', 'Enter')
            p.locator('#cross').wait_for()
            self.assertTrue(loader.called)
            p.locator("#importMetro").uncheck()
            self.click("city-new")
            p.locator("dialog").wait_for(state="hidden")
            self.assertIn('徐州', p.locator('#cityTitle').inner_text())
            self.assertTrue(p.locator('#osmCredit').is_visible())
            for x in (210, 500):
                p.locator('#map').click(position={'x': x, 'y': 330})
            self.field('name', '新城站')
            coords = [float(p.locator('#inspector [data-key='+k+']').input_value()) for k in ('lng','lat')]
            self.click('locate-city')
            p.locator('#cross').wait_for()
            p.select_option('#cityWidth', '64')
            p.locator('#cross').wait_for()
            self.click('city-current')
            p.locator('dialog').wait_for(state='hidden')
            self.assertIn('64 km', p.locator('#cityTitle').inner_text())
            after = [float(p.locator('#inspector [data-key='+k+']').input_value()) for k in ('lng','lat')]
            self.assertEqual(coords, after)
            doc = self.project()
            self.assertTrue(doc['image'].startswith('data:image/png'))
        with patch('map_tiles.tile', side_effect=AssertionError('Unexpected offline tile request')) as loader:
            self.blank()
            self.click('project')
            self.upload('load', self.dir/'本地工程.rail.json')
            p.locator('#cityTitle').wait_for()
            self.click('preview')
            self.assertEqual(self.project(), doc)
            loader.assert_not_called()
        self.assertEqual(self.errors, [])

    def test_render(self):
        p = self.page
        self.demo()
        self.blank()
        p.locator("#map").click(position={"x": 162, "y": 186})
        p.locator("#map").click(position={"x": 470, "y": 327})
        self.click("back")
        self.field("seconds", 1.5)
        self.click("settings")
        for key, value in (("introSec", 1), ("titleSec", 0), ("outroSec", 0)):
            self.field(key, value, "dialog")
        self.click("apply-settings")
        self.click("export")
        p.locator('dialog [data-key="size"]').select_option("1280")
        p.locator('dialog [data-key="fps"]').select_option("24")
        self.click("render")
        p.get_by_text("视频已导出").wait_for(timeout=45000)
        output, = server.OUTPUT.glob("*.mp4")
        meta = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-of", "json", output]))["streams"][0]
        self.assertEqual((meta["codec_name"], meta["width"], meta["nb_frames"]), ("h264", 1280, "60"))
        self.assertEqual(self.errors, [])

    def test_map_and_document(self):
        p = self.page
        self.demo()
        self.click("layers")
        geo = {"type":"FeatureCollection","features":[{"type":"Feature","properties":{"highway":"primary"},"geometry":{"type":"LineString","coordinates":[[121.1,31.1],[121.3,31.5],[121.7,31.9]]}}]}
        self.upload("map-geo", {"name":"道路.geojson","mimeType":"application/json","buffer":json.dumps(geo).encode()})
        p.locator("dialog .thumb").wait_for()
        self.click("apply-map")
        self.click("new-plan")
        doc = p.context.new_page()
        doc.set_content("<p>海城 2015</p>")
        pdf = doc.pdf()
        doc.close()
        self.upload("plan-image", {"name":"规划.pdf","mimeType":"application/pdf","buffer":pdf})
        p.locator("#pdf-preview img").wait_for()
        self.click("pdf-apply")
        p.locator("#inspector img.thumb").wait_for()
        p.locator("#inspector [data-key=pageMode]").select_option("full")
        self.click("clip")
        p.wait_for_timeout(1400)
        self.click("play")
        self.click("edit")
        data = self.project()
        self.assertEqual(data["events"][-1]["pageMode"], "full")
        self.assertAlmostEqual(data["geo"]["lng"], 121.4)
        self.assertTrue(data["events"][-1]["image"].startswith("data:image/png"))
        self.assertEqual(self.errors, [])


if __name__ == "__main__":
    unittest.main()
