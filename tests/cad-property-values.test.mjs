import test from 'node:test'
import assert from 'node:assert/strict'
import {loadTsModule} from './helpers/loadTsModule.mjs'
const {medicalPropertyValue:format}=await loadTsModule('src/cad/cadTree.ts')
const {medicalPatternPresets:presets}=await loadTsModule('src/cad/medicalPatterns.ts')
const field=(input,id=input)=>({id,name:id,kind:'text',input})

test('contours show a name and point count without exposing raw coordinates or mask data',()=>{
 for(const preset of presets){const values={pattern:preset.pattern,_patternSource:preset.id,_patternName:preset.name},before=JSON.stringify(values)
  assert.match(format(field('pattern'),values),new RegExp('^'+preset.name+' · \\d+ 点$'));assert.equal(JSON.stringify(values),before)
 }
 assert.equal(format(field('pattern'),{pattern:'0,0,0;1,0,0;0,1,0'}),'自定义轮廓 · 3 点')
 assert.equal(format(field('pattern'),{pattern:presets[1].pattern}),'圆形 · 48 点')
 assert.equal(format(field('pattern'),{pattern:'mask:64:64:'+'1'.repeat(4096),_patternName:'标记轮廓.png'}),'标记轮廓.png')
})
test('locations and vectors have bounded display precision; multiple points and object references are summarized',()=>{
 const values={position:'0.015066974936877755,5.195714840746704,-0.000001',axis:'0.000001,0,0.999999',path:presets[2].pattern},before=JSON.stringify(values)
 assert.equal(format(field('points','position'),values),'(0.015, 5.196, 0) mm')
 assert.equal(format(field('vector','axis'),values),'(0, 0, 1)')
 assert.equal(format(field('curve','path'),values),'64 个控制点')
 assert.equal(format(field('points','position'),{position:'0,0,0;1,1,1'}),'2 个控制点')
 assert.equal(format(field('curve','path'),{path:'curve-id'},{objects:[{id:'curve-id',name:'边界曲线'}]}),'边界曲线')
 assert.equal(JSON.stringify(values),before)
})
test('dimensions, hole references and invalid fields stay readable',()=>{
 assert.equal(format({id:'depth',kind:'number',name:'深度',unit:'mm'},{depth:3.141592653589793}),'3.142 mm')
 assert.equal(format(field('hole'),{hole:'hole-b'},{holes:[{id:'hole-a'},{id:'hole-b'}]}),'孔 2')
 assert.equal(format(field('hole'),{hole:'gone'}),'未关联孔位')
 assert.equal(format(field('points'),{points:'invalid'}),'坐标需检查')
 assert.equal(format({id:'depth',kind:'number',name:'深度'},{depth:'NaN'}),'数值需检查')
 assert.equal(format(field('points'),{}),'—')
})
