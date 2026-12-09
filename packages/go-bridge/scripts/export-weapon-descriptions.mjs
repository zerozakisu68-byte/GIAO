import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..')
const locales=path.join(root,'vendor/genshin-optimizer/libs/gi/dm-localization/assets/locales')
const flatten=v=>typeof v==='string'?v:v&&typeof v==='object'?Object.values(v).map(flatten).join(' '):''
const clean=v=>flatten(v).replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim()
const result={}
for(const file of fs.readdirSync(path.join(locales,'chs')).filter(f=>/^weapon_.*_gen\.json$/.test(f))){
  const key=file.slice(7,-9)
  const read=locale=>JSON.parse(fs.readFileSync(path.join(locales,locale,file),'utf8'))
  const chs=read('chs'),en=read('en')
  if(!chs.passiveDescription)continue
  result[key]=Array.from({length:5},(_,i)=>({chs:clean(chs.passiveDescription[i]),en:clean(en.passiveDescription?.[i])}))
}
fs.writeFileSync(path.join(root,'packages/go-bridge/src/generated/weapon_descriptions.json'),JSON.stringify(result),'utf8')
console.log(`Exported five refinement descriptions for ${Object.keys(result).length} weapons.`)
