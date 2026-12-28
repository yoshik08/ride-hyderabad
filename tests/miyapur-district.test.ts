// The district is selected at module load. Keep value imports of game
// modules after miyapur-world installs the worker's name and projection.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { loadWorld, BOUNDS, file, toLat, toLon, toX, toZ } from './miyapur-world.ts'
import type { Ctx } from '../src/core/types.ts'
import type { Landmark } from '../src/landmarks/index.ts'

const { districtOf, linkTo, districtPath, workerName, start } = await import('../src/districts/active.ts')
const { read, write, KEY, OLD } = await import('../src/game/save.ts')
const { Bike, EV, MODE } = await import('../src/bike/physics.ts')
const { OnFoot } = await import('../src/bike/onfoot.ts')
const { Router, join } = await import('../src/game/route.ts')
const { Atlas } = await import('../src/game/atlas.ts')
const { JOBS } = await import('../src/game/jobs.ts')
const { TRIALS, viaSpots, VIA } = await import('../src/game/trials.ts')
const { MIYAPUR_SECRETS } = await import('../src/districts/miyapur/routes.ts')
const { atView, albums, compose, earnedViews } = await import('../src/districts/miyapur/views.ts')
const { easeTurn, paceLesson, schoolProgress } = await import('../src/districts/miyapur/lesson.ts')
const { CENTRE, OUTLINE, world, ROOF, COMPOUND } = await import('../src/districts/miyapur/landmarks/mdav/campus.ts')
const { Mesher } = await import('../src/core/mesh.ts')
const { DT, IDS } = await import('./ride-lib.ts')
const W = await loadWorld()
const { roads, ground, solids } = W
const router = new Router(roads)
const atlas = Atlas.of(roads, router)
const json = (name:string) => JSON.parse(readFileSync(file(name),'utf8'))

test('Miyapur · the named worker, rider, map and ambient grid use one district', () => {
  assert.equal(districtOf('?hour=8&district=miyapur'), 'miyapur'); assert.equal(districtOf('?district=gachibowli'), 'gachibowli')
  for (const s of ['', '?district=miyapur2', '?to=miyapur']) assert.equal(districtOf(s), '')
  assert.equal(workerName('ground'),'hyd:miyapur')
  assert.ok(readFileSync(new URL('../index.html',import.meta.url),'utf8').includes([start.lat,start.lon,start.heading].join(',')))
  assert.equal(districtPath('world/roads.json'),'miyapur/world/roads.json')
  assert.equal(districtPath('assets/ui/footprints.bin'),'miyapur/footprints.bin')
  assert.equal(districtPath('assets/audio/places.bin.gz'),'miyapur/audio/places.bin.gz')
  assert.equal(districtPath('assets/people/rider.glb'),'assets/people/rider.glb')
  for (const axis of [BOUNDS.x0, 0, BOUNDS.x1]) assert.ok(Math.abs(toX(toLon(axis))-axis)<1e-7)
  for (const axis of [BOUNDS.z0, 0, BOUNDS.z1]) assert.ok(Math.abs(toZ(toLat(axis))-axis)<1e-7)
})

test('Switching scenes preserves a no-save ride and GPU fallback without moving the spawn', () => {
  assert.equal(linkTo('miyapur', ''), './?district=miyapur')
  assert.equal(linkTo('', '?district=miyapur'), './')
  const there = linkTo('miyapur', '?nosave&gl=1&lean=2&q=0&ll=17.44,78.38&view=free&hour=1')
  assert.equal(there, './?district=miyapur&nosave=&gl=1&lean=2&q=0')
  assert.equal(linkTo('', there.slice(2)), './?nosave=&gl=1&lean=2&q=0')
})

test('Miyapur · shipped terrain covers the ride area, all files match the bake', () => {
  const files: Record<string,[number,string]> = json('manifest.json').files
  for (const [path, [bytes, digest]] of Object.entries(files)) {
    const data = readFileSync(file(path))
    assert.equal(data.length,bytes,path)
    assert.equal(createHash('sha1').update(data).digest('hex').slice(0,12),digest,path)
  }
  for (let x=Math.floor(BOUNDS.x0/256); x<BOUNDS.x1/256; ++x) {
    for (let z=Math.floor(BOUNDS.z0/256); z<BOUNDS.z1/256; ++z) {
      for (const part of ['ground','paint','surf']) {
        const name = part+'/t_'+x+'_'+z+'.bin'
        assert.ok(files[name],name)
        assert.ok(gunzipSync(readFileSync(file(name))).length>0,name)
      }
    }
  }
})

test('Miyapur · the MDAV block follows the mapped U, with a separate closed perimeter', () => {
  const building = json('buildings/all.json').find((b:{lm?:string})=>b.lm==='mdav')
  assert.equal(building.id,'w355685771')
  assert.equal(building.lv,3)
  assert.equal(building.h,11)
  assert.equal(ROOF,building.h)
  for (const p of OUTLINE) {
    const [x,z] = world(p)
    assert.ok(building.p.some(([u,v]:number[])=>Math.hypot(u-x,v-z)<.32), 'outline at '+[x,z])
  }
  const perimeter=COMPOUND.map(world)
  const area=.5*Math.abs(perimeter.reduce((a,[x,z],i)=>{
    const [u,v]=perimeter[(i+1)%perimeter.length]
    return a+x*v-u*z
  },0))
  // Cadastral site area and the approximate open-map wall differ.
  assert.ok(Math.abs(area-6078.13)/6078.13<.12, 'area '+area)
  for (const [x,z] of perimeter) assert.ok(clearance(x,z)<.01)
  assert.ok(clearance(...CENTRE)>2)
  assert.ok(clearance(toX(start.lon),toZ(start.lat))>1.5)
})

test('Miyapur · all detail levels fit their culling radii and triangle budgets', async () => {
  const seen=new Set<string>()
  const ctx={ground,params:new URLSearchParams()} as Ctx
  const dir = new URL('../src/districts/miyapur/landmarks/',import.meta.url)
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    if(!entry.isDirectory()) continue
    const mod = await import(new URL(entry.name+'/index.ts',dir).href)
    const list: Landmark[] = mod.each ?? [mod.default]
    for (const l of list) {
      assert.ok(l.id && !seen.has(l.id),l.id)
      seen.add(l.id)
      for (const [limit, draws] of [
        [3000,[l.far]], [45000,[l.near,...l.parts??[]]], [25000,[l.close,...l.closeParts??[]]],
      ] as const) {
        const m=new Mesher()
        for (const draw of draws) draw?.(m,ctx,ground.base(...l.at))
        assert.ok(m.tris<=limit,l.id+' '+m.tris+' > '+limit)
        let reach=0
        for (const b of m.b) for (let i=0;i<b.nv;i++) {
          const [x,y,z]=[b.pos[i*3],b.pos[i*3+1],b.pos[i*3+2]]
          if(!Number.isFinite(y)) assert.fail('height of '+l.id)
          reach=Math.max(reach,x*x+z*z)
        }
        assert.ok(reach <= l.r*l.r, l.id+' extends beyond its bounds')
      }
    }
  }
  for (const id of ['mdav','miyapur-metro','matrusri-park','school-lane']) assert.ok(seen.has(id))
})

// Horizontal gap to the nearest obstacle at rider height. The broad phase
// also returns tall overhead structures and kerbs, both safe to ignore.
function clearance(x:number,z:number) {
  const q=solids.query(x,z,6),d=solids.data,y=ground.base(x,z)
  let gap=Infinity
  for (let i=0;i<q.n;i++) {
    const k=q.idx[i]*10
    if (d[k+6]>y+1.6 || d[k+7]<y+.21) continue
    const ax=d[k+1]-x,az=d[k+2]-z,dx=d[k+3]-d[k+1],dz=d[k+4]-d[k+2]
    const f=Math.max(0,Math.min(1,-(ax*dx+az*dz)/(dx*dx+dz*dz||1)))
    gap=Math.min(gap,Math.hypot(ax+dx*f,az+dz*f)-d[k+5])
  }
  return gap
}

test('Miyapur · each pickup is reachable, outside a wall and connected for all three vehicles', () => {
  assert.equal(Atlas.of(roads),atlas)
  assert.ok(atlas.halts.size>=19)
  assert.deepEqual(new Set(JOBS.map(j=>j.from)),new Set(atlas.halts.keys()))
  assert.equal(new Set(JOBS.map(j=>j.id)).size,JOBS.length)
  for (const h of atlas.halts.values()) {
    assert.ok(clearance(h.mx,h.mz)>.85,h.id+' marker is obstructed')
    assert.equal(ground.waterAt(h.mx,h.mz),-Infinity,h.id)
  }
  for (const vehicle of IDS) for (const job of JOBS) {
    const stops=[atlas.get(job.from), ...job.to.map(stop=>atlas.get(stop.at))]
    const parts=router.chain(stops,vehicle)
    assert.ok(parts && parts.length===stops.length-1,vehicle+' / '+job.id)
    for (const r of parts) assert.ok(r.len>5 && Number.isFinite(r.len),job.id)
    if (job.id==='science-fair') {
      assert.equal(job.slack,0)
      assert.ok(parts[0].len<400)
      assert.equal(stops.at(-1)?.id,'mdav')
    }
  }
})

test('Miyapur · collectibles sit on roads, timed courses avoid the school', () => {
  assert.ok(MIYAPUR_SECRETS.length>=12)
  for (const {x,z,id} of MIYAPUR_SECRETS) {
    assert.ok(roads.nearest(x,z,.5),id)
    assert.ok(clearance(x,z)>1.1,id)
  }
  assert.ok(TRIALS.length>=4)
  for(const vehicle of IDS) for (const t of TRIALS) {
    const parts=router.chain(viaSpots(t),vehicle,VIA)
    assert.ok(parts,t.id)
    const r=join(parts)
    assert.ok(r.len>=800)
    for (let i=0;i<r.n;i++) assert.ok(Math.hypot(r.x[i]-CENTRE[0],r.z[i]-CENTRE[1])>300,t.id)
  }
})

test('Miyapur · the actual first ride can be completed with two held right turns and a stop', () => {
  const dest=atlas.get('community')
  for (const id of IDS) for (const analogue of [true,false]) {
    const b=new Bike(id), I=b.input, o=b.out
    const x=toX(start.lon), z=toZ(start.lat)
    b.reset(W.world,x,z,start.heading*Math.PI/180,ground.base(x,z)+.32)
    let stage=0, lesson=0
    for (let i=0;i<120*90;i++) {
      if (stage===0 && o.x<608.9) stage++
      if (stage===1 && o.z<135) stage++
      if (stage===2 && o.z< -52) stage++
      if (stage===3 && o.x>602) stage++
      if (stage===4 && o.x>616) stage++
      I.analogue=analogue
      I.throttle=stage<5 ? (analogue?.62:1) : 0
      I.steer=stage===1||stage===3 ? 1 : 0
      I.brake=stage===5 ? .62 : 0
      paceLesson(I,o.x,o.z,o.heading,o.speed)
      easeTurn(I,o.x,o.z,o.heading,o.yawRate)
      b.step(DT,W.world)
      assert.equal(o.mode,MODE.RIDE,id)
      for(let j=0;j<o.eventCount;j++) assert.notEqual(o.events[j].type,EV.HIT,id)
      b.clearEvents()
      const distance=Math.hypot(o.x-dest.x,o.z-dest.z)
      if (schoolProgress(lesson,o.x,o.z,o.speed,I.brake,distance)===1) lesson++
      if(lesson===8) break
    }
    assert.equal(lesson,8,id+' / '+(analogue?'thumb':'keys')+' at '+[o.x,o.z])
  }
})

test('Miyapur · seven lakes use local levels and low streets stay walkable', () => {
  const levels=json('height.json').waters as number[][]
  assert.ok(levels.length>=7)
  for (const [x,z,x1,z1,y] of levels) {
    let found=false
    for(let u=Math.max(x,BOUNDS.x0)+2;u<Math.min(x1,BOUNDS.x1)&&!found;u+=4) {
      for(let v=Math.max(z,BOUNDS.z0)+2;v<Math.min(z1,BOUNDS.z1);v+=4) {
        if(ground.waterAt(u,v)===y){found=true;break}
      }
    }
    assert.ok(found,'missing water at '+[x,z,y])
  }
  // Downhill near Patel Cheruvu, several metres below the other lake.
  const f=new OnFoot(), w={ground,solids,movers:W.movers,bounds:BOUNDS}
  const wish={ahead:1,right:0,run:false,lock:true}
  assert.equal(ground.waterAt(-873,-29),-Infinity)
  assert.ok(ground.base(-873,-29)<ground.lakeY-.7)
  f.start(-873,ground.base(-873,-29),-29,-Math.PI/2)
  for(let i=0;i<360;++i) f.step(DT,wish,w)
  assert.ok(f.x< -879,f.x+' stuck on a dry street')
})

test('Miyapur · the project unlock survives a reload and joins what was earned in the other areas', () => {
  const old=JSON.stringify({rupees:578,taught:true})
  const slots=new Map([['hyd3d.ride',old]])
  const store={
    getItem:(k:string)=>slots.get(k)??null, setItem:(k:string,v:string)=>{slots.set(k,v)},
    removeItem:(k:string)=>{slots.delete(k)},
  }
  const save=read(store)
  assert.equal(save.rupees,578)
  assert.equal(save.at,null)
  const album=atView(toX(start.lon),toZ(start.lat))
  assert.ok(album && album.id==='mdav')
  const before=earnedViews(album,Object.keys(save.jobs))
  save.jobs['science-fair']={n:1,best:82}
  assert.ok(write(store,save))
  assert.ok(slots.has(KEY))
  assert.equal(slots.get('hyd3d.ride'),old)
  const after=earnedViews(album,Object.keys(read(store).jobs))
  assert.equal(after.views.length,before.views.length+2)
  assert.ok(after.views.some(v=>v.title.includes('planets')))
  assert.ok(after.views.at(-1)?.cricket)
  for(const a of albums) for(const v of a.views) for(const aspect of [.45,.94,1.5,2.17]) {
    const pose=compose(v,aspect)
    assert.ok(pose.every(Number.isFinite))
    assert.ok(pose[5]>0 && pose[5]<=82)
  }
})

test('Miyapur · each illustrated stamp has a destination inside its own photo area', async () => {
  const { dropPoint } = await import('../src/ui/map/arrival.ts')
  const { designs } = await import('../src/districts/miyapur/postmarks.ts')
  const ids=albums.map(a=>a.id)
  assert.equal(new Set(ids).size,10)
  assert.deepEqual(new Set(Object.keys(designs)),new Set(ids))
  const map=json('../map.json')
  for (const id of ids) {
    const site=map.places.find((p:{id:string})=>p.id===id)
    assert.ok(site,id)
    assert.equal(atView(site.x,site.z)?.id,id)
    assert.ok(designs[id].name && designs[id].subject)
    assert.ok(designs[id].block.length + designs[id].line.length > 20)
    const {lat,lon}=dropPoint({roads},site)
    const x=toX(lon), z=toZ(lat)
    assert.equal(atView(x,z)?.id,id)
    assert.ok(clearance(x,z)>.75,id+' arrival')
    assert.equal(ground.waterAt(x,z),-Infinity,id)
  }
})

test('Miyapur · stamp books ignore unknown stops, duplicates and damaged local storage', async () => {
  const { Stamps } = await import('../src/districts/miyapur/stamps.ts')
  let value='["unknown","mdav",false,"mdav"]'
  const store={
    getItem:(k:string)=>k===OLD.miyapur+'.stamps'?value:null,
    setItem:(k:string,v:string)=>{assert.equal(k,OLD.miyapur+'.stamps'); value=v},
  }
  const book=new Stamps(store)
  assert.equal(book.total,1)
  assert.ok(book.found('mdav'))
  assert.equal(book.add('mdav'),false)
  assert.equal(book.add('unknown'),false)
  for(const a of albums.slice(1)) assert.ok(book.add(a.id))
  assert.equal(new Stamps(store).total,albums.length)
  for (value of ['null','[', '{"id":"mdav"}','1']) assert.equal(new Stamps(store).total,0)
  const deny=():never=>{throw Error('Storage unavailable')}
  const privateBook=new Stamps({getItem:deny,setItem:deny})
  assert.ok(privateBook.add('mdav'))
  assert.ok(privateBook.found('mdav'))
  assert.equal(new Stamps().total,0)
})

test('Binary assets · packed and raw readers agree, including files already decoded by HTTP', async () => {
  const { unpackBin } = await import('../src/core/unpack.ts')
  const { gzipSync } = await import('node:zlib')
  const raw=Uint8Array.from([12,0,1,7,32,0,31,139,255])
  const gz=new Uint8Array(gzipSync(raw))
  assert.deepEqual(new Uint8Array(await unpackBin(gz.buffer)),raw)
  for(const arr of [new Uint8Array(),new Uint8Array([31]),raw]) {
    assert.equal(await unpackBin(arr.buffer),arr.buffer)
  }
  await assert.rejects(unpackBin(gz.buffer.slice(0,6)))
})

test('Miyapur · pinching keeps the same point under the fingers and panning stays in frame', async () => {
  const {Lens}=await import('../src/districts/miyapur/lens.ts')
  const l=new Lens(), from={x:.31,y:.56}, to={x:.35,y:.5}
  l.focus(2.5,from,to)
  assert.ok(Math.abs(l.left+to.x/l.scale-from.x)<.00001)
  assert.ok(Math.abs(l.top+to.y/l.scale-from.y)<.00001)
  for (const direction of [-8,8]) {
    l.focus(10,from,{x:direction,y:-direction})
    assert.equal(l.scale,4)
    assert.ok(l.left>=0 && l.left+1/l.scale<=1)
    assert.ok(l.top>=0 && l.top+1/l.scale<=1)
  }
  l.focus(.01)
  assert.deepEqual([l.scale,l.left,l.top],[1,0,0])
})

test('Miyapur · the west-lane find puts the paper kite in the sky and adds the park view', async () => {
  const {game}=await import('../src/game/store.ts')
  const {kites}=await import('../src/districts/miyapur/landmarks/matrusri-park/kites.ts')
  const {AT}=await import('../src/districts/miyapur/landmarks/matrusri-park/garden.ts')
  const item=MIYAPUR_SECRETS.find(s=>s.id==='kite')!
  const park=atView(item.x,item.z)!
  assert.equal(park.id,'matrusri-park')
  const old=game.secrets
  try {
    game.secrets=[{id:item.id,name:item.name,hint:item.hint,found:false}]
    assert.equal(earnedViews(park,[],game.secrets),park)
    let tris=0
    const ctx={time:0,ground,env:{wind:{length:()=>2}},
      mats:{meshes:(b:{ni:number}[])=>{for(const e of b)tris+=e.ni/3;return []}},
    } as unknown as Ctx
    const {extra,update}=kites()
    const group=extra(ctx,ground.base(...AT))
    const [kite,line]=group.children
    assert.ok(tris>100 && tris<2000)
    assert.ok(!kite.visible && !line.visible)
    game.secrets[0].found=true
    const unlocked=earnedViews(park,[],game.secrets)
    assert.equal(unlocked.views.length,park.views.length+1)
    assert.equal(unlocked.views.at(-1)?.title,'Kite Season')
    const start=kite.position.clone()
    let length=0
    for (let i=0;i<240;i++) {
      ctx.time=i/16
      update(1/16,ctx)
      assert.ok(kite.visible && line.visible && line.scale.y>10)
      const current=kite.position.distanceTo(line.position)
      length ||= current
      assert.ok(Math.abs(current-length)<1e-6)
      if(!i)start.copy(kite.position)
    }
    assert.ok(start.distanceTo(kite.position)>.05)
  } finally { game.secrets=old }
})
