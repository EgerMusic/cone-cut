import loadHighs from 'highs';
import wasmUrl from 'highs/runtime?url';
import { calculate, calculateByLength } from './solver.js';
self.onmessage = async ({ data }) => {
  try {
    const byLength = data.previous ? undefined : calculateByLength(data.config);
    if (byLength) self.postMessage({ byLength });
    const result = await calculate(data.config, data.options, {
      previous: data.previous ?? byLength,
      loadRuntime: () => loadHighs({ locateFile: () => wasmUrl }),
      onProgress: progress => self.postMessage({ progress }),
    });
    self.postMessage({ result });
  } catch (error) { self.postMessage({ error: error.message }); }
};
