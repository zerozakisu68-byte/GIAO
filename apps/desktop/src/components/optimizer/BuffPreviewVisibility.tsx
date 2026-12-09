import { createContext } from 'react'
export const BuffPreviewVisibility = createContext<((id:string,visible:boolean)=>void)|null>(null)
