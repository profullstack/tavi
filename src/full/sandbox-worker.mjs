// One hosted run: QuickJS for WASI on the files the parent wrote. The parent ends this thread at the time limit.
import {WASI} from 'node:wasi'
import {workerData,parentPort} from 'node:worker_threads'
const {module,dir,args,stdin,stdout}=workerData
const wasi=new WASI({version:'preview1',args:['qjs',...args],env:{},preopens:{'/run':dir},stdin,stdout,stderr:stdout,returnOnExit:true})
const instance=await WebAssembly.instantiate(module,wasi.getImportObject())
parentPort.postMessage({exit:wasi.start(instance)})
