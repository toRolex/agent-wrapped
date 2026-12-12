import test from 'node:test'
import assert from 'node:assert/strict'
import {createYear} from '../scripts/year.mjs'
import {render} from '../scripts/render.mjs'

test('a private prompt never enters the offline story, even with one conversation',()=>{
 const stats=createYear(2026)
 const base={session:'fake',at:Date.UTC(2026,3,1),source:'codex'}
 stats.emit({...base,id:'p',kind:'prompt',text:'继续 PRIVATE-CONVERSATION </script> alert(1)',project:'PRIVATE-PROJECT'})
 stats.emit({...base,id:'a',kind:'reply',text:'PRIVATE-REPLY'})
 const data=stats.finish()
 const html=render({...data,name:'我',demo:false})
 assert.equal(data.valid,1)
 assert.doesNotMatch(html,/PRIVATE-(CONVERSATION|PROJECT|REPLY)/)
 assert.equal((html.match(/data:image\/jpeg;base64,/g)||[]).length,20)
 assert.equal((html.match(/data:font\/ttf;base64,/g)||[]).length,9)
 assert.doesNotMatch(html,/<script[^>]+src=|<link[^>]+href=|fetch\(|XMLHttpRequest/i)
 assert.deepEqual(JSON.parse(html.match(/^const F=(.+)$/m)[1]).active,['04-01'])
})
