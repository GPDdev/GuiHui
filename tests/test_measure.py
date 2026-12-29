"""Geometry and canvas readouts. No map service or external imagery is needed."""
from pathlib import Path
import unittest

from playwright.sync_api import sync_playwright


class MeasureTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        engine = sync_playwright().start()
        cls.addClassCleanup(engine.stop)
        browser = engine.chromium.launch(channel="msedge")
        cls.addClassCleanup(browser.close)
        cls.page = browser.new_page()
        cls.page.set_content('<canvas id="cv" width="900" height="600"></canvas>')
        web = Path(__file__).resolve().parents[1] / "web"
        for script in ["model.js", "draw.js", "measure.js"]:
            cls.page.add_script_tag(path=web / script)
        cls.page.add_script_tag(content="""
            const station=(x,y)=>({kind:'station',x,y}),bend=(x,y)=>({kind:'bend',x,y});
            const context=document.querySelector('#cv').getContext('2d');
            const camera={x:450,y:300,z:1};
            const labels=[];
            const drawLabel=context.fillText.bind(context);
            context.fillText=(label,...args)=>{labels.push(label);drawLabel(label,...args)};
        """)

    def test_smooth_stations_and_control_points(self):
        result = self.page.evaluate("""()=>{
          const line={points:[station(50,90),station(170,90),station(170,220)]};
          const original=JSON.stringify(line),straight=geometry(line,10),g=geometry(line,10,26,true);
          const points=[station(0,0),bend(100,0),station(100,100)];
          const rounded=geometry({points},10,26,true);
          points[1].trackAnchor=true;
          const fixed=geometry({points},10,26,true);
          return [
            straight.samples.length===3 && straight.km===2.5,
            g.samples.some(pt=>pt.y<89)&&g.samples.some(pt=>pt.x>171),
            g.nodes.every(pt=>dist(g.at(pt.s),pt)<1e-7),
            JSON.stringify(line)===original,
            rounded.nodes.length===2&&!rounded.samples.some(pt=>pt.x===100&&pt.y===0),
            fixed.nodes.length===2&&fixed.samples.some(pt=>pt.x===100&&pt.y===0)
          ];
        }""")
        self.assertEqual(result, [True] * len(result))

    def test_ring_seam_and_short_legs(self):
        result = self.page.evaluate("""()=>{
          const a=station(35,60);
          const ring=geometry({points:[a,station(340,60),station(340,365),station(35,365),a]},10,26,true);
          const prev=ring.at(ring.length-.01),next=ring.at(.01);
          const tiny=geometry({points:[a,a,bend(35.001,60),bend(35.002,60),station(301,60)]},10,26,true);
          return [dist(mixPt(prev,next,.5),a),tiny.length,
            tiny.samples.every(pt=>Number.isFinite(pt.s)&&pt.x>=35-1e-5&&pt.x<=301+1e-5)];
        }""")
        self.assertLess(result[0], .001)
        self.assertAlmostEqual(result[1], 266, places=5)
        self.assertTrue(result[2])

    def test_nearest_uses_spline_and_preserves_insertion_order(self):
        result = self.page.evaluate("""()=>{
          const line={points:[station(60,100),{kind:'label',x:10,y:4},station(400,100),station(400,440)]};
          const g=geometry(line,10,26,true);
          const point=g.samples[17],hit=Measure.nearest(point,line,1,g,{meters:10});
          const p={smoothRoute:true,meters:10},v=hit.point;
          const km=Measure.distance(context,p,camera,900,600,line,v,hit.index);
          const points=line.points.slice();points.splice(hit.index,0,station(v.x,v.y));
          const real=geometry({points},10,26,true);
          return [hit.index,dist(point,v),Math.abs(100-point.y),km,real.nodes[1].s*.01,
                  Measure.nearest(line.points[0],line,1,g,p).index];
        }""")
        self.assertEqual(result[0], 2)
        self.assertLess(result[1], 1e-6)
        self.assertGreater(result[2], 10)
        self.assertAlmostEqual(result[3], result[4])
        self.assertEqual(result[5], -1)

    def test_scale_and_distance_rendering(self):
        result = self.page.evaluate("""()=>{
          labels.length=0;
          const p={meters:10},scales=[1,4].map(z=>Measure.scale(context,p,{...camera,z},900,600,true));
          const line={km:150,points:[station(80,200),station(180,200),bend(280,200)]};
          const v=station(280,300);
          const km=Measure.distance(context,p,camera,900,600,line,v);
          const expected=geometry({points:[...line.points,v]},10).km-1;
          const n=labels.length;
          Measure.distance(context,p,camera,900,600,{points:[bend(12,32)]},v);
          return [scales,km,expected,n,labels];
        }""")
        scales, km, expected, count, labels = result
        self.assertAlmostEqual(scales[0]["length"] * 10, scales[0]["meters"])
        self.assertAlmostEqual(scales[1]["length"] * 2.5, scales[1]["meters"])
        self.assertEqual(labels[:2], ["1 km", "200 m"])
        self.assertAlmostEqual(km, expected)
        self.assertEqual(labels[2], f"距上站  {expected:.2f} km")
        self.assertEqual(count, len(labels))


if __name__ == "__main__":
    unittest.main()
