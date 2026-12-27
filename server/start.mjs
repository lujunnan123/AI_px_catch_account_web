import { createServer } from 'node:http'
import { createGateway } from './gateway.mjs'

const gateway = createGateway()
createServer(gateway.handle).on('close', gateway.close).listen(8780, '127.0.0.1', () => {
  console.log('管理台接口已启动：http://127.0.0.1:8780/api/')
})
