const recordTypes = Object.freeze({
  createProgram: 'programs', updateProgram: 'programs',
  createWorkout: 'workouts', updateWorkout: 'workouts',
  createAppointment: 'calendar', updateAppointment: 'calendar'
});
const origin = 'r12-coach-editor';
const identifier = /^[A-Za-z0-9_-]{1,100}$/;
export const isCoachRecordAction = kind => Object.hasOwn(recordTypes, kind);
export function coachRecordCommand(kind, input) {
  if (!isCoachRecordAction(kind) || !input || typeof input !== 'object') throw Error('Invalid operation');
  const collection = recordTypes[kind];
  const update = kind.startsWith('update');
  const keys = new Set(['title', ...(update ? ['id','revision'] : []), ...(collection === 'calendar' ? ['date','time'] : [])]);
  if (Object.keys(input).some(key => !keys.has(key))) throw Error('Unexpected field');
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title || title.length > 120) throw Error('Invalid title');
  const fields = {title};
  if (collection === 'calendar') {
    const {date,time} = input;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Invalid appointment');
    const parsed = new Date(date+'T00:00:00Z');
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== date) throw Error('Invalid appointment date');
    Object.assign(fields,{date,time});
  }
  if (!update) return {collection,fields:{...fields,editorOrigin:origin,revision:1}};
  const {id,revision} = input;
  if (typeof id !== 'string' || !identifier.test(id) || ['__proto__','prototype','constructor'].includes(id) ||
      !Number.isSafeInteger(revision) || revision < 1 || revision >= Number.MAX_SAFE_INTEGER) throw Error('Invalid record revision');
  return {collection,id,revision,fields};
}
export function coachRecordUpdate(command, existing, clientId) {
  if (!command.id || existing?.clientId !== clientId || existing.editorOrigin !== origin ||
      existing.revision !== command.revision) throw Error('Record changed or cannot be edited. Refresh and retry.');
  return {...command.fields,revision:command.revision+1};
}

