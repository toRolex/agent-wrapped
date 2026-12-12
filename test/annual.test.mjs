import test from 'node:test'
import assert from 'node:assert/strict'
import { createYear } from '../scripts/year.mjs'
test('usage, midnight, overlap, last day and duplicates',()=>{
 const y=createYear(2026)
 const start=Date.parse('2025-12-31T16:00:00Z')
 const emit=(kind,session,id,m,fields)=>y.emit({kind,session,id,at:start+m*60000,...fields})
 emit('prompt','a','old',-1,{text:'继续'})
 for(const s of ['a','b']){
  emit('prompt',s,'p'+s,0,{text:'继续'})
  emit('usage',s,'u'+s,2,{input:100,cache:10,write:0,output:40,think:12,model:'gpt-4o'})
  emit('span',s,'s'+s,3,{start:start+(s==='a'?0:60000)})
 }
 emit('usage','a','ua',2,{input:100,cache:10,write:0,output:40,think:12,model:'gpt-4o'})
 emit('reply','a','r',3,{text:'private detail'})
 emit('reply','b','r2',365*24*60,{text:'next year'})
 const f=y.finish()
 assert.equal(f.total,300);assert.equal(f.prompts,2);assert.equal(f.valid,2)
 assert.equal(f.peakN,2);assert.equal(f.wall,180000);assert.equal(f.totalExec,300000)
 assert.equal(f.think,24);assert.equal(f.byHour[72],2)
 assert.deepEqual(f.active,['01-01']);assert.equal(f.streak,1)
 assert.deepEqual(f.sentences,[['继续',2]])
 assert(!JSON.stringify(f).includes('private detail'))
})
