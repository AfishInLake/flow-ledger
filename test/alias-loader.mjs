// 把 @/xxx 映射到 <项目>/src/xxx。只在测试里用，构建时由 vite.config.js 的 alias 负责。
const SRC = new URL('../src/', import.meta.url);

// 同步 resolve：registerHooks 在进程内同步调用，register() 也接受同步钩子。
export function resolve(specifier, context, next) {
  if (specifier.startsWith('@/')) {
    return next(new URL(specifier.slice(2), SRC).href, context);
  }
  return next(specifier, context);
}