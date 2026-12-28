import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BALLS, BALL, CONTACT, EARLY, LATE, PLANT, WICKET, Over, drive, incoming, outgoing, serve } from '../src/districts/miyapur/cricket/over.ts'
import { Stroke, OFFSET } from '../src/districts/miyapur/cricket/pose.ts'
import { Rig } from '../src/bike/rig.ts'
import plan from '../src/districts/miyapur/landmarks/matrusri-park/site.json' with { type:'json' }

const near=(a:number,b:number,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} should be within ${eps} of ${b}`)
const oval=(x:number,z:number)=>(x/plan.radius[0])**2+(z/plan.radius[1])**2

test('Miyapur cricket · every toss bounces once, meets the blade and can score each value',()=>{
  for (let i=0;i<BALLS;i++){
    const d=serve(i), v={x:0,y:0,z:0}
    for(let j=0;j<=128;j++){
      incoming(v,d,d.duration*j/128)
      assert.ok(v.y>=BALL-1e-6)
      assert.ok(oval(v.x,v.z)<1)
    }
    near(v.x,CONTACT)
    near(v.y,d.y)
    near(v.z,d.line)
    near(incoming(v,d,d.bounce).y,BALL)
    assert.ok(d.rise>0 && d.rise<9.81*d.bounce-d.start)
    assert.ok(CONTACT>-WICKET && CONTACT<WICKET)
    assert.equal(drive(d,0).value,6)
    assert.equal(drive(d,Infinity).value,0)
    assert.equal(drive(d,-EARLY-.001).value,0)
    assert.equal(drive(d,LATE+.001).value,0)
    const set=new Set<number>()
    for(let delay=-.24;delay<.2;delay+=.004){
      const shot=drive(d,delay)
      set.add(shot.value)
      if(!shot.value)continue
      for(let t=0;t<shot.duration;t+=.028){
        outgoing(v,d,shot,t)
        assert.ok(v.y>=BALL-1e-5 && oval(v.x,v.z)<1.000001)
      }
      outgoing(v,d,shot,shot.duration)
      if(shot.value>=4)near(oval(v.x,v.z),1)
      else near(v.y,BALL)
      if(shot.value===6)assert.equal(shot.arcs.length,1)
      if(shot.value===4)assert.ok(shot.arcs.length>1)
    }
    assert.deepEqual([...set].sort(),[0,1,2,4,6])
  }
})

test('Miyapur cricket · the pose places the sweet spot at contact',()=>{
  const g=new Rig(), p=new Stroke(), o=new Over()
  for(let i=0;i<BALLS;i++){
    o.delivery=serve(i)
    o.state='delivery'
    o.tapped=o.delivery.ideal
    o.time=o.delivery.duration
    p.pose(g,o)
    near(PLANT-(p.x+.48*p.dx),CONTACT,.008)
    near(OFFSET-(p.z+.48*p.dz),o.delivery.line,.008)
    near(p.y+.48*p.dy,o.delivery.y,.008)
    for(let j=0;j<100;j++){
      o.time=.03*j
      p.pose(g,o)
      near(Math.hypot(p.dx,p.dy,p.dz),1)
      assert.ok(g.Q.every(Number.isFinite) && g.P.every(Number.isFinite))
      assert.ok(p.y+.686*p.dy>-.01)
    }
  }
})

test('Miyapur cricket · six balls at 20, 30 and 60 fps, one swing each and a clean replay',()=>{
  for(const fps of [20,30,60]){
    const o=new Over()
    assert.equal(o.swing(),false)
    o.start()
    assert.equal(o.swing(),false)
    for(let f=0;f<fps*45 && !o.waiting;f++){
      if(o.state==='delivery' && !o.hasSwung && o.time>=o.delivery.ideal-.36/fps){
        assert.ok(o.swing())
        assert.ok(!o.swing())
      }
      o.tick(1/fps)
    }
    assert.equal(o.state,'end')
    assert.equal(o.runs,36)
    assert.equal(o.scores.length,6)
    o.tick(2)
    assert.equal(o.runs,36)
    o.start()
    assert.equal(o.runs,0)
    assert.equal(o.index,0)
    for(let f=0;f<fps*40 && !o.waiting;f++)o.tick(1/fps)
    assert.equal(o.state,'end')
    assert.deepEqual(o.scores,[0,0,0,0,0,0])
  }
})
