import {join} from 'node:path';
import {z} from 'zod';

export const slug=z.string().regex(/^(?!con$|prn$|aux$|nul$|(?:com|lpt)[0-9]$)[a-z0-9][a-z0-9_-]{0,39}$/);
export function projectRoot(base:string,project='default'){
  return project==='default'?base:join(base,'projects',slug.parse(project));
}
