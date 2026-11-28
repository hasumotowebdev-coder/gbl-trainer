// The clock is monotonic. Scheduled callbacks only refresh; deadlines decide outcomes.
export function createTicker(callback, { schedule = fn => setTimeout(fn, 40), cancel = clearTimeout } = {}) {
  let handle = null, generation = 0;
  return {
    start() {
      this.stop(); const token = generation;
      const tick = () => {
        if (token !== generation) return;
        callback();
        if (token === generation) handle = schedule(tick);
      };
      handle = schedule(tick);
    },
    stop() { generation++; if (handle !== null) cancel(handle); handle = null; }
  };
}
