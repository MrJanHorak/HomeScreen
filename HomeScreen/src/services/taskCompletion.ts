import type {TaskItem} from '../../../shared/src/types';

/** Long enough to notice and correct a slip with a remote. */
export const UNDO_MS = 6000;
/** A refresh that started before Google saved the change may still list the task. */
const SETTLE_MS = 30_000;

export const taskKey = (task: TaskItem) => `${task.tasklistId || ''}:${task.id}`;
interface Completion {task: TaskItem; state: 'undo' | 'sending' | 'done'; doneAt?: number; timer?: ReturnType<typeof setTimeout>}

/** Hold a completed task back for a moment, so Undo needs no second change in Google Tasks. */
export function createTaskCompletion({send, changed, failed}: {
  send: (task: TaskItem) => Promise<unknown>;
  changed: (states: Record<string, Completion['state']>) => void;
  failed: (task: TaskItem) => void;
}) {
  const completions = new Map<string, Completion>();
  let active = true;
  const publish = () => {if (active) changed(Object.fromEntries([...completions].map(([key, {state}]) => [key, state])));};

  async function commit(key: string) {
    const item = completions.get(key);
    if (!active || item?.state !== 'undo') return;
    clearTimeout(item.timer);
    item.state = 'sending';
    publish();
    try {
      await send(item.task);
      item.state = 'done';
      item.doneAt = Date.now();
    } catch {
      completions.delete(key);
      if (active) failed(item.task);
    }
    publish();
  }
  return {
    complete(task: TaskItem) {
      const key = taskKey(task);
      if (!active || completions.has(key)) return;
      completions.set(key, {task, state: 'undo', timer: setTimeout(() => void commit(key), UNDO_MS)});
      publish();
    },
    undo(task: TaskItem) {
      const item = completions.get(taskKey(task));
      if (item?.state !== 'undo') return;
      clearTimeout(item.timer);
      completions.delete(taskKey(task));
      publish();
    },
    /** Timers can stop in the background, so leaving the app sends what was already confirmed. */
    flush() {for (const key of completions.keys()) void commit(key);},
    /** Once Google has caught up, the refreshed list is the only record. */
    refreshed() {
      const before = completions.size;
      for (const [key, item] of completions) if (item.doneAt && Date.now() - item.doneAt > SETTLE_MS) completions.delete(key);
      if (completions.size !== before) publish();
    },
    /** Signing out within the undo time leaves the task as it was. */
    dispose() {
      active = false;
      for (const {timer} of completions.values()) clearTimeout(timer);
      completions.clear();
    },
  };
}
