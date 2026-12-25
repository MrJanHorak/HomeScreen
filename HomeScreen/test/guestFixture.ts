// The real app with only Firebase and the TV's storage replaced, so requests can be checked end to end.
type User = {uid: string; getIdToken: () => Promise<string>};
export const auth: {currentUser: User | null} = {currentUser: null};
let notify: ((user: User | null) => void) | undefined;
export const onAuthStateChanged = (_auth: unknown, listener: (user: User | null) => void) => {
  notify = listener;
  queueMicrotask(() => listener(null));
  return () => {notify = undefined;};
};
const change = (user: User | null) => {auth.currentUser = user; notify?.(user);};
export const signInWithCustomToken = async (_auth: unknown, uid: string) => change({uid, getIdToken: async () => 'fixture-token'});
export const signOut = async () => change(null);

const storage = {
  getItem: async (key: string) => localStorage.getItem(key),
  setItem: async (key: string, value: string) => localStorage.setItem(key, value),
  removeItem: async (key: string) => localStorage.removeItem(key),
  multiRemove: async (keys: string[]) => keys.forEach((key) => localStorage.removeItem(key)),
  multiGet: async (keys: string[]) => keys.map((key) => [key, localStorage.getItem(key)]),
  multiSet: async (pairs: [string, string][]) => pairs.forEach(([key, value]) => localStorage.setItem(key, value)),
};
export default storage;
