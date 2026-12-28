import { OLD } from '../../game/save.ts'
import { albums } from './views.ts'

const storeKey=OLD.miyapur+'.stamps'
const titles=albums.map(a=>a.id)

export class Stamps {
  private have: Set<string>
  private store?:Pick<Storage,'setItem'>
  constructor(store?:Pick<Storage,'getItem'|'setItem'>) {
    this.store=store
    let marks:unknown
    try { marks=JSON.parse(store?.getItem(storeKey) ?? '[]') } catch { /* Start an empty book. */ }
    this.have=new Set(Array.isArray(marks)?marks.filter(id=>titles.includes(id)):[])
  }
  get total() { return this.have.size }
  found(id:string) { return this.have.has(id) }
  add(id:string) {
    if(!titles.includes(id) || this.found(id))return false
    this.have.add(id)
    try { this.store?.setItem(storeKey,JSON.stringify([...this.have])) } catch { /* Keep this ride's stamps in memory. */ }
    return true
  }
}

export function collection(enabled:boolean) {
  try { if(enabled)return new Stamps(localStorage) } catch { /* Private window. */ }
  return new Stamps()
}
