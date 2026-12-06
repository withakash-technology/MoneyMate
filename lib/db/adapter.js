// A tiny async SQLite interface so the app (expo-sqlite) and the Jest tests
// (better-sqlite3) run the exact same repository and sync code.
//
//   exec(sql)               run statements, no result
//   run(sql, params)        -> { changes }
//   all(sql, params)        -> rows
//   get(sql, params)        -> row | null
//   transaction(fn)         BEGIN / COMMIT, ROLLBACK on throw; serialized
//
// `primitives` supplies the first four; this adds the serialized transaction.
export const createAdapter = ({ exec, run, all, get }) => {
  let chain = Promise.resolve();
  const transaction = (fn) => {
    const next = chain.then(async () => {
      await exec('BEGIN IMMEDIATE');
      try {
        const result = await fn();
        await exec('COMMIT');
        return result;
      } catch (e) {
        try { await exec('ROLLBACK'); } catch { /* connection already rolled back */ }
        throw e;
      }
    });
    chain = next.catch(() => {});
    return next;
  };
  return { exec, run, all, get, transaction };
};
