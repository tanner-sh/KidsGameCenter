import { mkdirSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { join } from 'node:path'
import { format } from 'prettier'
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { engine: { type: 'string', default: 'vue' }, name: { type: 'string' } },
})
const [id] = positionals,
  engine = values.engine
if (
  positionals.length !== 1 ||
  !/^[a-z][a-z-]{0,39}$/.test(id) ||
  id === 'constructor' ||
  !['vue', 'canvas', 'pixi', 'three', 'physics', 'custom'].includes(engine)
) {
  throw Error(
    '用法 npm run game:create -- maze --engine vue|canvas|pixi|three|physics|custom [--name 迷宫]',
  )
}
const dir = join('src/games', id)
mkdirSync(dir)
const write = async (file, text) =>
  writeFileSync(
    join(dir, file),
    await format(text, { filepath: file, semi: false, singleQuote: true, printWidth: 105 }),
  )
mkdirSync(join(dir, 'assets'))
await write(
  'manifest.json',
  JSON.stringify({
    id,
    name: values.name || id,
    version: '1.0.0',
    kind: 'fox',
    category: '动动手',
    bg: '#8ed5ff',
    hint: '点一下试试吧',
    order: 100,
    engine,
    age: 3,
    orientation: 'any',
    input: ['touch', 'mouse'],
    difficulty: [1, 2],
    offline: true,
    multiplayer: false,
    achievements: [],
    schemaVersion: 1,
    slots: { best: 'max', progress: 'json' },
    performance: { targetFPS: 60, fallbackFPS: 30 },
  }),
)
const demo = {
  canvas: `import {surface} from '../../engines/canvas'
 function draw(){const c=surface(canvas,el.clientWidth,el.clientHeight,ctx.loop.ratio)
 c.clearRect(0,0,el.clientWidth,el.clientHeight);c.fillStyle='orange';c.beginPath();c.arc(el.clientWidth/2,el.clientHeight/2,50,0,2*Math.PI);c.fill()}
 draw();resize=draw`,
  physics: `import {physics} from '../../engines/physics'
 import {surface} from '../../engines/canvas'
 import Matter from 'matter-js'
 const world=physics(ctx).world
 const ball=Matter.Bodies.circle(80,50,28,{restitution:.95})
 Matter.Composite.add(world,[ball,Matter.Bodies.rectangle(80,250,160,10,{isStatic:true})])
 ctx.loop.frame(()=>{const c=surface(canvas,el.clientWidth,el.clientHeight,ctx.loop.ratio)
 c.clearRect(0,0,el.clientWidth,el.clientHeight);c.fillStyle='orange';c.beginPath();c.arc(ball.position.x,ball.position.y,28,0,2*Math.PI);c.fill()})`,
  pixi: `import {scene,texture} from '../../engines/pixi'
 const view=await scene(ctx,el)
 const tile=texture(96,c=>{c.fillStyle='orange';c.fillRect(0,0,96,96)})
 let angle=0
 ctx.loop.frame(dt=>{angle+=dt*45;view.begin(el.clientWidth,el.clientHeight);view.sprite(tile,el.clientWidth/2,el.clientHeight/2,96,angle);view.end()})`,
  three: `import {renderer3D} from '../../engines/three'
 import * as T from 'three'
 const renderer=renderer3D(ctx,canvas,()=>{canvas.hidden=true})
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1,.1,100)
 camera.position.z=4
 const cube=new T.Mesh(new T.BoxGeometry(),new T.MeshNormalMaterial())
 scene.add(cube)
 ctx.own(()=>{cube.geometry.dispose();cube.material.dispose()})
 resize=()=>{renderer.setSize(el.clientWidth,el.clientHeight,false);camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix()}
 resize()
 ctx.loop.frame(dt=>{cube.rotation.y+=dt;renderer.render(scene,camera)})`,
  custom: "el.textContent='点一下试试吧'",
}
if (engine === 'vue') {
  await write(
    'Game.vue',
    `<script setup lang="ts">
 import {ref} from 'vue'
 import {useGame} from '../../sdk'
 const ctx=useGame(),count=ref(0)
 function tap(){ctx.audio.note();void ctx.storage.submitScore(++count.value)}
 </script>
 <template><div class="center"><button @click="tap">⭐ {{count}}</button></div></template>`,
  )
} else {
  const code = demo[engine].split('\n').map((x) => x.trim())
  const imports = code.filter((x) => x.startsWith('import ')).join('\n')
  const body = code.filter((x) => !x.startsWith('import ')).join('\n')
  await write(
    'index.ts',
    `import type {GameInstance} from '../../sdk'
 ${imports}
 export default function create():GameInstance{
 let resize:()=>void=()=>{}
 return {
 async init(el,ctx){
 let score=0
 ctx.input.bind(el,e=>{if(e.type==='pointerdown'){ctx.audio.note();void ctx.storage.submitScore(++score)}})
 ${['canvas', 'three', 'physics'].includes(engine) ? "const canvas=document.createElement('canvas');canvas.style.cssText='width:100%;height:100%';el.append(canvas);ctx.own(()=>canvas.remove())" : ''}
 ${body}
 },start(){},pause(){},resume(){},resize(){resize()},destroy(){}
 }
 }`,
  )
}
await write(
  'manifest.test.mjs',
  `import test from 'node:test'
import assert from 'node:assert/strict'
import manifest from './manifest.json' with {type:'json'}
import {catalog} from '../../../shared/catalog.mjs'
test('${id} manifest',()=>assert.equal(catalog({'${id}/manifest.json':manifest}).games[0].id,'${id}'))`,
)
console.log('已创建 ' + dir)
