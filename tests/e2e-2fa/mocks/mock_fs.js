export const getFirestore = () => ({});
export const doc = (...a) => a;
export const getDoc = async (ref) => ({ exists: () => ref[1] === "administradores" ? false : true, data: () => ({ ativo: false }) });
export const setDoc = async () => {};
export const serverTimestamp = () => null;
