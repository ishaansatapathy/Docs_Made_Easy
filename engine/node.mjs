// Lets Node run the TypeScript of the engine directly: the imports there have no file ending.
import { registerHooks } from 'node:module';
registerHooks({ resolve: (name, context, next) => next(name.startsWith('.') && !/\.\w+$/.test(name) && !context.parentURL?.includes('/node_modules/') ? `${name}.ts` : name, context) });
