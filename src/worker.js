import { calculate } from './solver.js';
self.onmessage=({data})=>{try{self.postMessage({result:calculate(data)});}catch(e){self.postMessage({error:e.message});}};
