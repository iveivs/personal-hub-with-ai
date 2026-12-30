import {createApp} from './app';
import {scheduledSync} from './features/tyuttori/sync';
import type {Bindings} from './types';
const app=createApp();
export default {fetch:app.fetch,scheduled(_event:ScheduledController,env:Bindings,ctx:ExecutionContext){ctx.waitUntil(scheduledSync(env));}};
