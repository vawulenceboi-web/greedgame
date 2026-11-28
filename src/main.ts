import { debugView } from './debug'

const q = new URLSearchParams(location.search)
if (q.has('debug')) debugView(q.get('debug') || 'chars')
