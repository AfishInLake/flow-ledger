// Node 不认识 Vite 的 @ 别名，测试进程先挂这个解析钩子，src 里的 @/ 才能被 node --test 解析。
import { register, registerHooks } from 'node:module';
import { resolve } from './alias-loader.mjs';

// register() 在 Node 26 上已标记废弃，新版本的 registerHooks 在进程内同步生效；
// 引擎最低支持 20.19，老版本还得走 register()。
if (typeof registerHooks === 'function') {
  registerHooks({ resolve });
} else {
  register('./alias-loader.mjs', import.meta.url);
}